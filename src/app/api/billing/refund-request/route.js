/**
 * POST /api/billing/refund-request
 *
 * A user asking for a refund from the cancel modal. Refunds are MANUAL — this
 * does NOT issue one. It computes the user's real usage + tenure server-side,
 * applies the refund policy, and emails the founder (reply-to the user) so the
 * decision is grounded in data. Out-of-policy requests still send (never a hard
 * block — the founder decides); the email just flags them.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { evaluateRefundEligibility } from "@/lib/billing/refundPolicy";
import { scheduleCancellation } from "@/lib/billing/scheduleCancellation";
import { sendRefundRequestEmail } from "@/services/email";

export const runtime = "nodejs";

export async function POST(request) {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 2000) : "";

  const admin = createAdminClient();

  const { data: uc } = await admin
    .from("user_credits")
    .select("plan, monthly_grant, period_start, refund_requested_at")
    .eq("user_id", user.id)
    .maybeSingle();

  // Already asked — don't cancel again or send the founder a second email.
  if (uc?.refund_requested_at) {
    return NextResponse.json({ ok: true, alreadyRequested: true });
  }

  // Credits debited since the current period started (the month they paid for).
  // No period anchor → sum all-time debits for the founder's reference; policy
  // will treat the missing window as out-of-policy.
  let ledgerQuery = admin
    .from("credit_ledger")
    .select("delta")
    .eq("user_id", user.id)
    .eq("reason", "debit");
  if (uc?.period_start) ledgerQuery = ledgerQuery.gte("created_at", uc.period_start);
  const { data: debits } = await ledgerQuery;
  const creditsUsedThisPeriod = (debits || []).reduce((s, r) => s + Math.max(0, -(r.delta || 0)), 0);

  // Most recent subscription payment — the charge the founder would refund.
  const { data: lastPay } = await admin
    .from("payments")
    .select("amount_usd, stripe_invoice_id, stripe_payment_intent_id, created_at")
    .eq("user_id", user.id)
    .eq("type", "subscription")
    .eq("status", "paid")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const policy = evaluateRefundEligibility({
    creditsUsedThisPeriod,
    monthlyGrant: uc?.monthly_grant,
    periodStart: uc?.period_start,
    // The charge is the thing being refunded, so it anchors the 7-day window. On a
    // semi-annual plan the credit cycle restarts monthly while the charge does not,
    // and anchoring to the cycle would qualify month-five requests for a full-term
    // refund. Falls back to period_start when there's no payment on record.
    chargedAt: lastPay?.created_at,
  });

  // A refund request also cancels the subscription (the user is leaving). Do this
  // first — it's the state change they asked for. If it fails, stop and surface it.
  const cancel = await scheduleCancellation(user.id, user.email);
  if (!cancel.ok) {
    return NextResponse.json({ error: "Couldn't cancel your subscription. Please try again." }, { status: 502 });
  }

  const result = await sendRefundRequestEmail({
    email: user.email,
    plan: uc?.plan,
    creditsUsed: policy.creditsUsed,
    creditsCap: policy.creditsCap,
    daysOnPlan: policy.daysOnPlan,
    dayWindow: policy.dayWindow,
    eligible: policy.eligible,
    verdict: policy.reason,
    userReason: reason,
    lastCharge: lastPay
      ? { amountUsd: lastPay.amount_usd, date: lastPay.created_at, id: lastPay.stripe_invoice_id || lastPay.stripe_payment_intent_id }
      : null,
  });

  if (!result.success) {
    // The subscription IS canceled at this point — be honest about the partial state.
    return NextResponse.json(
      { error: "Your subscription was canceled, but we couldn't send the refund request. Email team@blot.dev and we'll handle it." },
      { status: 502 }
    );
  }

  // Mark it requested so a second click is told it's already in review.
  await admin
    .from("user_credits")
    .update({ refund_requested_at: new Date().toISOString() })
    .eq("user_id", user.id);

  return NextResponse.json({ ok: true });
}
