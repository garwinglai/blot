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
import { sendRefundRequestEmail } from "@/services/email";

export const runtime = "nodejs";

export async function POST() {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();

  const { data: uc } = await admin
    .from("user_credits")
    .select("plan, monthly_grant, period_start")
    .eq("user_id", user.id)
    .maybeSingle();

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

  // Most recent subscription payment — the $99 the founder would refund.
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
  });

  const result = await sendRefundRequestEmail({
    email: user.email,
    plan: uc?.plan,
    creditsUsed: policy.creditsUsed,
    creditsCap: policy.creditsCap,
    daysOnPlan: policy.daysOnPlan,
    dayWindow: policy.dayWindow,
    eligible: policy.eligible,
    reason: policy.reason,
    lastCharge: lastPay
      ? { amountUsd: lastPay.amount_usd, date: lastPay.created_at, id: lastPay.stripe_invoice_id || lastPay.stripe_payment_intent_id }
      : null,
  });

  if (!result.success) {
    return NextResponse.json({ error: "Couldn't send your request right now. Please email us directly." }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}
