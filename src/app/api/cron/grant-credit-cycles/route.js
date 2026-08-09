/**
 * GET /api/cron/grant-credit-cycles — daily monthly-credit drip for subscribers
 * whose STRIPE BILLING interval is longer than their CREDIT cycle.
 *
 * A monthly subscriber gets credits from `invoice.paid`: one invoice, one grant,
 * one month. A semi-annual subscriber pays once for six months, so only one of
 * those six grants has an invoice behind it. This cron issues the other five.
 *
 * Why not just grant six months upfront at checkout: the plan pool is expiring
 * (use-it-or-lose-it), so a single 6x drop lets a user burn half a year of our
 * COGS in week one and then sit dry for five months. The drip keeps the meter the
 * same for every subscriber, whichever way they pay.
 *
 * Idempotent per cycle via a `cycle_marker` ledger row, so a re-run, an overlapping
 * invocation, or a manual trigger can't double-grant.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";
import { grantMonthlyCredits } from "@/lib/billing/credits";
import {
  planForStripePrice,
  intervalForStripePrice,
  billingIntervalFromPrice,
  nextCreditCycleEnd,
} from "@/lib/billing/creditConfig";
import { recordCronRun } from "@/services/cron/heartbeat";

export const runtime = "nodejs";

/**
 * Walk cycle windows forward from `from` until one contains `now`. Normally this
 * is a single step — it only iterates further if the cron was down for months.
 * Returns the CURRENT window, because the plan pool is reset (not accumulated):
 * granting each missed month in turn would just overwrite itself, so only the
 * live window matters. Capped so a corrupt date can't spin.
 */
function currentCycleWindow(from, now) {
  let start = from;
  for (let i = 0; i < 24; i++) {
    const end = nextCreditCycleEnd(start);
    if (!end) return null;
    if (end > now) return { start, end };
    start = end;
  }
  return null;
}

export async function GET(request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  let stripe;
  try {
    stripe = getStripe();
  } catch {
    await recordCronRun({ name: "grant-credit-cycles", startedAt, ok: false, errors: ["billing not configured"] });
    return NextResponse.json({ error: "Billing not configured" }, { status: 503 });
  }

  const admin = createAdminClient();
  const now = new Date();

  // EVERY live subscriber, not just ones whose cycle has visibly lapsed. Filtering
  // on `period_end <= now` in SQL looks tighter but silently skips the rows that
  // most need attention: a row whose period_end holds a 6-MONTH date (written by
  // an older webhook, or by any path that mistook the billing date for the credit
  // cycle) sits in the future forever, is never selected, and never drips. Those
  // are repaired below. Monthly subscribers are filtered out in the loop — the
  // interval lives in Stripe, not in our schema, so SQL can't see it.
  const { data: due, error } = await admin
    .from("user_credits")
    .select("user_id, plan, period_start, period_end, stripe_subscription_id, subscription_status")
    .in("subscription_status", ["active", "canceling"])
    .not("stripe_subscription_id", "is", null)
    .neq("plan", "free");

  if (error) {
    console.error("[grant-credit-cycles] query failed:", error.message);
    await recordCronRun({ name: "grant-credit-cycles", startedAt, ok: false, errors: [error.message] });
    return NextResponse.json({ error: "query failed" }, { status: 500 });
  }

  let granted = 0;
  let skippedMonthly = 0;
  let skippedTermOver = 0;
  let repaired = 0;
  let notDue = 0;
  const errors = [];

  for (const row of due || []) {
    try {
      const sub = await stripe.subscriptions.retrieve(row.stripe_subscription_id);
      const item = sub.items?.data?.[0];
      const priceId = item?.price?.id;
      // Stripe's own recurring data FIRST. This gate decides whether a
      // subscriber gets dripped at all, so an interval that mis-resolves to
      // "monthly" here means a semi-annual subscriber is skipped every single
      // run and never receives months 2 through 6.
      const interval =
        billingIntervalFromPrice(item?.price)
        || intervalForStripePrice(priceId)
        || sub.metadata?.interval
        || "monthly";

      // Monthly: invoice.paid owns the grant. A stale period_end here means a
      // renewal webhook was missed or is in flight — granting would race it and
      // hand out a second month, so we only flag it.
      if (interval === "monthly") {
        skippedMonthly++;
        console.warn(
          `[grant-credit-cycles] monthly sub ${row.stripe_subscription_id} has an expired credit cycle ` +
            `(period_end ${row.period_end}) — check for a missed invoice.paid.`,
        );
        continue;
      }

      // Only drip INSIDE a term the user has already paid for. Past the term end
      // the renewal invoice (or a cancellation) is the event that decides what
      // happens next, and it isn't ours to pre-empt.
      const termEnd = item?.current_period_end ?? sub.current_period_end;
      if (!termEnd || new Date(termEnd * 1000) <= now) {
        skippedTermOver++;
        continue;
      }
      if (!["active", "trialing", "past_due"].includes(sub.status)) {
        skippedTermOver++;
        continue;
      }

      // Repair a period_end that can't be a monthly credit cycle. The credit cycle
      // always runs one month from period_start, so anything past that is a
      // billing date that leaked into the wrong column. Clamp it and move on
      // WITHOUT granting — the corrected date may still be in the future, and
      // granting here would hand out a cycle the user hasn't reached.
      const anchor = row.period_start ? new Date(row.period_start) : null;
      const expectedEnd = anchor ? nextCreditCycleEnd(anchor) : null;
      const storedEnd = row.period_end ? new Date(row.period_end) : null;
      if (expectedEnd && (!storedEnd || storedEnd > expectedEnd)) {
        await admin
          .from("user_credits")
          .update({ period_end: expectedEnd.toISOString(), updated_at: new Date().toISOString() })
          .eq("user_id", row.user_id);
        console.warn(
          `[grant-credit-cycles] repaired credit cycle for ${row.user_id}: ` +
            `${row.period_end} -> ${expectedEnd.toISOString()} (anchor ${row.period_start})`,
        );
        repaired++;
        if (expectedEnd > now) { notDue++; continue; }
        row.period_end = expectedEnd.toISOString();
      }

      if (!row.period_end || new Date(row.period_end) > now) { notDue++; continue; }

      const window = currentCycleWindow(new Date(row.period_end), now);
      if (!window) {
        errors.push({ userId: row.user_id, reason: "no resolvable cycle window" });
        continue;
      }
      // Never let a cycle claim to run past the term it was paid for.
      const cycleEnd = new Date(Math.min(window.end.getTime(), termEnd * 1000));

      // Plan from Stripe, not our row — a scheduled plan change lands on the
      // subscription first, and the grant has to match what they're actually on.
      const plan = planForStripePrice(priceId) || sub.metadata?.plan || row.plan;

      const amount = await grantMonthlyCredits({
        userId: row.user_id,
        plan,
        periodStart: window.start.toISOString(),
        periodEnd: cycleEnd.toISOString(),
        cycleMarker: `cycle:${row.stripe_subscription_id}:${window.start.toISOString()}`,
      });
      if (amount > 0) granted++;
    } catch (e) {
      console.error(`[grant-credit-cycles] user ${row.user_id} failed:`, e?.message);
      errors.push({ userId: row.user_id, reason: e?.message });
    }
  }

  // This heartbeat also settles an ambiguity the credit ledger alone could not: grants
  // land from BOTH this cron and Stripe's invoice.paid webhook, so a grant row was never
  // proof this ran. Now the run itself is on the record, granted or not.
  await recordCronRun({
    name: "grant-credit-cycles",
    startedAt,
    processed: due?.length || 0,
    idle: !(due?.length),
    errors,
    details: { granted, repaired, not_due: notDue, skipped_monthly: skippedMonthly, skipped_term_over: skippedTermOver },
  });

  return NextResponse.json({
    ok: true,
    subscribers: due?.length || 0,
    granted,
    repaired,
    notDue,
    skippedMonthly,
    skippedTermOver,
    errors,
  });
}
