/**
 * GET /api/billing/status — current plan, credit balance, and the plan/top-up
 * options the billing UI needs.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import {
  PLANS,
  SIGNUP_GRANT,
  PRO_SIGNUP_BONUS,
  REFERRAL_REWARD,
  TOPUP_PER_CREDIT_USD,
  TOPUP_MIN_USD,
  TOPUP_PRESETS_USD,
} from "@/lib/billing/creditConfig";

const appUrl = () =>
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://blot.dev");

export const runtime = "nodejs";

export async function GET() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: uc } = await supabase
    .from("user_credits")
    .select("plan, balance, subscription_balance, monthly_grant, subscription_status, period_start, period_end, early_bird, auto_spend_purchased, refund_requested_at")
    .eq("user_id", user.id)
    .maybeSingle();

  // balance column = purchased pool; subscription_balance = plan/free allotment.
  const planBalance = uc?.subscription_balance || 0;
  const purchasedBalance = uc?.balance || 0;

  // Purchased bar = "how much of this period's purchased credits have I used" —
  // parallel to the plan bar, and bounded (a never-expiring wallet has no natural
  // lifetime total). Numerator = purchased-pool spend THIS period (from the
  // per-debit `from_rollover` tag); denominator = that spend + what's left. Top-ups
  // raise the balance (more headroom, lower %); usage raises the spend (higher %);
  // renewal advances period_start so it resets. Free users have no period → all-time.
  const periodStart = uc?.period_start || null;
  const { data: spent } = await supabase.rpc("purchased_rollover_spent", {
    p_user_id: user.id,
    p_since: periodStart,
  });
  const purchasedSpent = Math.max(0, spent || 0);
  const purchasedTotal = purchasedSpent + purchasedBalance;

  return NextResponse.json({
    plan: uc?.plan || "free",
    balance: planBalance + purchasedBalance,
    planBalance,
    purchasedBalance,
    purchasedTotal,
    monthlyGrant: uc?.monthly_grant || 0,
    subscriptionStatus: uc?.subscription_status || "inactive",
    refundRequested: !!uc?.refund_requested_at,
    periodEnd: uc?.period_end || null,
    earlyBird: uc?.early_bird || false,
    // Defaults to true (matches the column default) so the toggle reflects the
    // live spend behavior even before the column exists / for legacy rows.
    autoSpendPurchased: uc?.auto_spend_purchased ?? true,
    proSignupBonus: PRO_SIGNUP_BONUS,
    referralReward: REFERRAL_REWARD,
    referralLink: `${appUrl()}/?ref=${user.id}`,
    freeGrant: SIGNUP_GRANT,
    pro: { credits: PLANS.pro.credits, priceUsd: PLANS.pro.priceUsd },
    topup: { perCreditUsd: TOPUP_PER_CREDIT_USD, minUsd: TOPUP_MIN_USD, presets: TOPUP_PRESETS_USD },
  });
}
