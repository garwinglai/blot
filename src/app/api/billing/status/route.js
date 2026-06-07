/**
 * GET /api/billing/status — current plan, credit balance, and the plan/top-up
 * options the billing UI needs.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import {
  PLANS,
  SIGNUP_GRANT,
  EARLY_BIRD_SIGNUP_BONUS,
  TOPUP_PER_CREDIT_USD,
  TOPUP_MIN_USD,
  TOPUP_PRESETS_USD,
} from "@/lib/billing/creditConfig";

export const runtime = "nodejs";

export async function GET() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: uc } = await supabase
    .from("user_credits")
    .select("plan, balance, subscription_balance, monthly_grant, subscription_status, period_end, early_bird")
    .eq("user_id", user.id)
    .maybeSingle();

  // Lifetime credits that entered the purchased (rollover) pool — top-ups plus the
  // one-time early-member bonus. The denominator for the purchased usage bar.
  const { data: topupRows } = await supabase
    .from("credit_ledger").select("delta").eq("user_id", user.id)
    .in("reason", ["topup", "grant_early_bird_bonus"]);
  const purchasedTotal = (topupRows || []).reduce((sum, r) => sum + Math.max(0, r.delta || 0), 0);

  // balance column = purchased pool; subscription_balance = plan/free allotment.
  const planBalance = uc?.subscription_balance || 0;
  const purchasedBalance = uc?.balance || 0;

  return NextResponse.json({
    plan: uc?.plan || "free",
    balance: planBalance + purchasedBalance,
    planBalance,
    purchasedBalance,
    purchasedTotal,
    monthlyGrant: uc?.monthly_grant || 0,
    subscriptionStatus: uc?.subscription_status || "inactive",
    periodEnd: uc?.period_end || null,
    earlyBird: uc?.early_bird || false,
    earlyBirdBonus: EARLY_BIRD_SIGNUP_BONUS,
    freeGrant: SIGNUP_GRANT,
    pro: { credits: PLANS.pro.credits, priceUsd: PLANS.pro.priceUsd },
    topup: { perCreditUsd: TOPUP_PER_CREDIT_USD, minUsd: TOPUP_MIN_USD, presets: TOPUP_PRESETS_USD },
  });
}
