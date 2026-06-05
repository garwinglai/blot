/**
 * GET /api/billing/status — current plan, credit balance, and the plan/top-up
 * options the billing UI needs.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { PLANS, TOPUP_PACKS, SIGNUP_GRANT } from "@/lib/billing/creditConfig";

export const runtime = "nodejs";

export async function GET() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: uc } = await supabase
    .from("user_credits")
    .select("plan, balance, subscription_balance, subscription_status, period_end, early_bird")
    .eq("user_id", user.id)
    .maybeSingle();

  return NextResponse.json({
    plan: uc?.plan || "free",
    balance: (uc?.balance || 0) + (uc?.subscription_balance || 0),
    rolloverBalance: uc?.balance || 0,
    subscriptionBalance: uc?.subscription_balance || 0,
    subscriptionStatus: uc?.subscription_status || "inactive",
    periodEnd: uc?.period_end || null,
    earlyBird: uc?.early_bird || false,
    freeGrant: SIGNUP_GRANT,
    pro: { credits: PLANS.pro.credits, priceUsd: PLANS.pro.priceUsd },
    topups: TOPUP_PACKS.map((p) => ({ id: p.id, credits: p.credits, priceUsd: p.priceUsd })),
  });
}
