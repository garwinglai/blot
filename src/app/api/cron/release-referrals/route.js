/**
 * GET /api/cron/release-referrals — pays out referrers whose hold has elapsed.
 *
 * The friend's half of a referral is granted the moment they pay, by the
 * invoice.paid webhook. The referrer's half waits REFERRAL_HOLD_DAYS so a
 * refund inside that window cancels it, and this is what releases it.
 *
 * A cron rather than a webhook because the trigger is the PASSAGE OF TIME, not
 * an event: nothing happens on day 30 for Stripe to tell us about. Daily is the
 * right resolution for a 30-day hold — the cost of a reward landing a few hours
 * late is nothing, and a tighter schedule would just re-scan the same rows.
 *
 * Idempotent: every payout is claimed with a conditional status flip, so a
 * re-run, an overlapping invocation, or a manual trigger cannot double-grant.
 */

import { NextResponse } from "next/server";
import { releaseMaturedReferralRewards } from "@/lib/billing/credits";
import { recordCronRun } from "@/services/cron/heartbeat";

export const runtime = "nodejs";

export async function GET(request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  try {
    const { released, voided, held, errors } = await releaseMaturedReferralRewards();

    await recordCronRun({
      name: "release-referrals",
      startedAt,
      processed: released + voided + held,
      idle: released + voided + held === 0,
      errors,
      details: { released, voided, held },
    });

    return NextResponse.json({ ok: true, released, voided, held, errors });
  } catch (e) {
    console.error("[release-referrals] failed:", e?.message);
    await recordCronRun({ name: "release-referrals", startedAt, ok: false, errors: [e?.message] });
    return NextResponse.json({ error: "release failed" }, { status: 500 });
  }
}
