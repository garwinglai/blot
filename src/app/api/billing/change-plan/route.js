/**
 * POST /api/billing/change-plan — move an EXISTING subscriber between paid plans
 * and/or billing intervals.
 * Body: { targetPlan?, targetInterval? }  or  { action: "cancel_downgrade" }
 *
 * Either field may be omitted, in which case the current value is kept — so this
 * one endpoint handles "switch tier", "switch to bi-annual", and both at once.
 *
 * Every change is one of two shapes:
 *
 *   NOW (more commitment): a higher tier, or the same tier on a longer interval.
 *     Stripe charges the prorated difference immediately (always_invoice +
 *     error_if_incomplete, so a failed card aborts with no changes). A TIER
 *     upgrade also grants the full credit delta (+23,000 on Light→Pro) into the
 *     expiring pool. A pure INTERVAL switch grants nothing — the monthly credit
 *     cycle is unchanged by how often the card is charged.
 *
 *   AT PERIOD END (less commitment): a lower tier, or the same tier on a shorter
 *     interval. Scheduled via a Stripe subscription schedule; the user keeps their
 *     current plan and credits until then, and the next renewal invoice grants the
 *     new plan. Recorded as pending_plan. Bi-annual → monthly waits because the
 *     user already prepaid the six months.
 *
 *   cancel_downgrade: release the schedule, clearing the pending change.
 *
 * Free / no-subscription users cannot change here — they must buy via Checkout.
 * Credits are granted here (upgrade) or by the webhook (renewal), never twice: the
 * delta grant is idempotent on the proration invoice id.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { getStripe } from "@/services/stripe";
import { PLANS, PAID_PLAN_IDS, BILLING_INTERVALS } from "@/lib/billing/creditConfig";
import { resolvePlanChange, immediateChangeParams } from "@/lib/billing/planChange";
import { applyUpgradeCreditDelta } from "@/lib/billing/credits";

export const runtime = "nodejs";

const iso = (unixSeconds) => (unixSeconds ? new Date(unixSeconds * 1000).toISOString() : null);

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let stripe;
  try {
    stripe = getStripe();
  } catch {
    return NextResponse.json({ error: "Billing is not configured yet." }, { status: 503 });
  }

  const { targetPlan: rawPlan, targetInterval: rawInterval, action } = await request.json();
  const admin = createAdminClient();

  const { data: uc } = await supabase
    .from("user_credits")
    .select("plan, subscription_status, stripe_subscription_id, period_end, pending_plan")
    .eq("user_id", user.id)
    .maybeSingle();

  const currentPlan = uc?.plan || "free";
  const subId = uc?.stripe_subscription_id;
  const activeSub = subId && ["active", "canceling", "past_due"].includes(uc?.subscription_status);

  // Cancel a pending switch — release the schedule, keep everything as it is.
  // Gated on the SCHEDULE, not on pending_plan: an interval-only switch (bi-annual
  // → monthly) changes no plan, so there'd be nothing in pending_plan to find and
  // the user would have no way to undo it.
  if (action === "cancel_downgrade") {
    if (!subId) return NextResponse.json({ error: "no_pending_change" }, { status: 400 });
    try {
      const sub = await stripe.subscriptions.retrieve(subId);
      if (!sub.schedule) {
        return NextResponse.json({ error: "no_pending_change" }, { status: 400 });
      }
      await stripe.subscriptionSchedules.release(sub.schedule);
    } catch (e) {
      console.error("[change-plan] release schedule failed:", e?.message);
      return NextResponse.json({ error: "stripe" }, { status: 502 });
    }
    await admin.from("user_credits").update({ pending_plan: null, updated_at: new Date().toISOString() }).eq("user_id", user.id);
    return NextResponse.json({ ok: true, plan: currentPlan, pendingPlan: null });
  }

  // Omitting a field means "keep what I'm on", so a caller can change tier,
  // interval, or both without having to restate the other.
  const targetPlan = rawPlan ?? currentPlan;
  if (!PAID_PLAN_IDS.includes(targetPlan)) {
    return NextResponse.json({ error: "invalid_plan" }, { status: 400 });
  }
  if (rawInterval != null && !BILLING_INTERVALS.includes(rawInterval)) {
    return NextResponse.json({ error: "invalid_interval" }, { status: 400 });
  }
  // Free / lapsed users buy a fresh subscription via Checkout, not here.
  if (!activeSub) {
    return NextResponse.json({ error: "no_active_subscription", useCheckout: true }, { status: 409 });
  }

  try {
    const sub = await stripe.subscriptions.retrieve(subId);
    // Same resolver the preview endpoint uses, so the amount the user approved is
    // the amount this charges.
    const change = resolvePlanChange({
      sub,
      currentPlan,
      targetPlan: rawPlan ?? undefined,
      targetInterval: rawInterval ?? undefined,
    });
    const { itemId, currentInterval, interval, priceId: newPrice, direction } = change;

    if (change.unchanged && !uc?.pending_plan) {
      return NextResponse.json({ error: "already_on_plan" }, { status: 400 });
    }
    if (!newPrice) return NextResponse.json({ error: "price_not_configured" }, { status: 503 });

    if (direction > 0) {
      // ── NOW — immediate, prorated charge ──
      // On a tier upgrade this also grants the credit delta. On a pure interval
      // switch (same tier, monthly → bi-annual) the delta is 0 and
      // applyUpgradeCreditDelta no-ops, which is right: paying less often doesn't
      // change how many credits land each month.
      // Release any pending downgrade schedule first so it's a plain subscription.
      if (sub.schedule) await stripe.subscriptionSchedules.release(sub.schedule);
      const updated = await stripe.subscriptions.update(subId, {
        // Identical params to the preview (items, proration, anchor reset).
        ...immediateChangeParams(change),
        payment_behavior: "error_if_incomplete",
        // Upgrading implies staying — clear any pending cancel so it doesn't lapse.
        cancel_at_period_end: false,
        metadata: { ...sub.metadata, userId: user.id, plan: targetPlan, interval },
      });
      const invoiceId =
        typeof updated.latest_invoice === "string" ? updated.latest_invoice : updated.latest_invoice?.id;
      const creditsAdded = await applyUpgradeCreditDelta({
        userId: user.id, fromPlan: currentPlan, toPlan: targetPlan, invoiceId,
      });
      await admin.from("user_credits").update({
        plan: targetPlan,
        monthly_grant: PLANS[targetPlan].monthlyGrant,
        pending_plan: null,
        subscription_status: "active",
        // period_end is the CREDIT cycle, so it only tracks the Stripe billing date
        // on monthly. On semi-annual that date is the 6-month renewal, and writing
        // it here would push the next credit grant months out.
        // (2025+ API keeps current_period_end on the item; fall back for older.)
        period_end:
          (interval === "monthly"
            ? iso(updated.items?.data?.[0]?.current_period_end ?? updated.current_period_end)
            : null) || uc?.period_end,
        updated_at: new Date().toISOString(),
      }).eq("user_id", user.id);
      return NextResponse.json({ ok: true, plan: targetPlan, interval, creditsAdded });
    }

    // ── AT PERIOD END — schedule the switch; keep everything until then ──
    let scheduleId = sub.schedule;
    let createdSchedule = false;
    if (!scheduleId) {
      const created = await stripe.subscriptionSchedules.create({ from_subscription: subId });
      scheduleId = created.id;
      createdSchedule = true;
    }
    let current;
    try {
      const schedule = await stripe.subscriptionSchedules.retrieve(scheduleId);

      // The phase running RIGHT NOW — the one whose window contains this moment.
      // NOT the last phase: once a switch is already scheduled there are two, the
      // last one is in the FUTURE, and resending its start_date as the current
      // phase's is exactly what Stripe rejects with "You can not modify the start
      // date of the current phase". That made the first switch work and every
      // change of mind after it fail.
      const now = Math.floor(Date.now() / 1000);
      current =
        schedule.phases.find((p) => p.start_date <= now && (!p.end_date || now < p.end_date)) ||
        schedule.phases[0];

      // Two phases exactly: the untouched current one, then the new price. Any
      // previously scheduled phase is dropped, which is what changing your mind
      // about a pending switch should do.
      await stripe.subscriptionSchedules.update(scheduleId, {
        end_behavior: "release",
        phases: [
          {
            items: current.items.map((i) => ({ price: i.price, quantity: i.quantity || 1 })),
            start_date: current.start_date,
            end_date: current.end_date,
          },
          { items: [{ price: newPrice, quantity: 1 }] },
        ],
      });
    } catch (e) {
      // Creating the schedule succeeded but shaping it didn't, which would leave
      // the subscription schedule-managed with no pending change — a state that
      // blocks a later direct cancel. Undo our own half-finished work.
      if (createdSchedule) {
        try { await stripe.subscriptionSchedules.release(scheduleId); }
        catch (r) { console.error("[change-plan] release after failed update:", r?.message); }
      }
      throw e;
    }
    // The phase's end_date is the real switch moment (live from Stripe) — the next
    // RENEWAL, not the next credit reset. On monthly they coincide, so persisting it
    // also self-heals a period_end left stale by a missed webhook. On semi-annual
    // they don't, so period_end is left alone and the switch date is returned only.
    const switchAt = iso(current.end_date) || uc?.period_end;
    const planChanging = targetPlan !== currentPlan;
    await admin
      .from("user_credits")
      .update({
        // Only a real TIER change belongs here. On a pure interval downgrade the
        // plan is unchanged, and writing it would have the UI announce a switch to
        // the plan they're already on. (There's no pending_interval column, so a
        // scheduled bi-annual → monthly switch isn't surfaced in the UI until it
        // lands — Stripe still performs it, and customer.subscription.updated
        // syncs the state at that point.)
        ...(planChanging && { pending_plan: targetPlan }),
        // Self-heal the credit cycle only while the user IS on monthly, where the
        // renewal and the credit reset are the same moment. On bi-annual switchAt
        // is the term end, up to six months out — writing it there would push the
        // next credit grant past the horizon and stall the drip cron.
        ...(currentInterval === "monthly" && { period_end: switchAt }),
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id);
    return NextResponse.json({
      ok: true,
      plan: currentPlan,
      pendingPlan: planChanging ? targetPlan : null,
      pendingInterval: interval !== currentInterval ? interval : null,
      effectiveAt: switchAt,
    });
  } catch (e) {
    console.error("[change-plan] stripe failed:", e?.message);
    // A declined proration charge surfaces here — surface a clean error, no changes.
    return NextResponse.json({ error: "stripe", message: e?.message }, { status: 502 });
  }
}
