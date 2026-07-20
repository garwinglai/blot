/**
 * GET /api/billing/status — current plan, credit balance, and the plan/top-up
 * options the billing UI needs.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getStripe } from "@/services/stripe";
import {
  PLANS,
  PAID_PLAN_IDS,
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
    .select("plan, balance, subscription_balance, monthly_grant, subscription_status, period_start, period_end, early_bird, auto_spend_purchased, refund_requested_at, pending_plan, stripe_subscription_id")
    .eq("user_id", user.id)
    .maybeSingle();

  // The renewal date (used for "resets on", the cancel date, and the downgrade
  // switch date) must never read stale. The DB value can lag if a renewal webhook
  // was missed, so for an active subscriber we source it live from Stripe. Falls
  // back to the stored value if Stripe is unreachable.
  let periodEnd = uc?.period_end || null;
  const activeSub =
    uc?.stripe_subscription_id &&
    ["active", "canceling", "past_due"].includes(uc?.subscription_status);
  if (activeSub) {
    try {
      const sub = await getStripe().subscriptions.retrieve(uc.stripe_subscription_id);
      // Stripe's 2025+ API moved current_period_end off the subscription onto each
      // item; fall back to the top-level field for older API versions.
      const end = sub?.items?.data?.[0]?.current_period_end ?? sub?.current_period_end;
      if (end) periodEnd = new Date(end * 1000).toISOString();
    } catch {
      /* keep the stored value */
    }
  }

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
    periodEnd,
    earlyBird: uc?.early_bird || false,
    // Defaults to true (matches the column default) so the toggle reflects the
    // live spend behavior even before the column exists / for legacy rows.
    autoSpendPurchased: uc?.auto_spend_purchased ?? true,
    proSignupBonus: PRO_SIGNUP_BONUS,
    referralReward: REFERRAL_REWARD,
    referralLink: `${appUrl()}/?ref=${user.id}`,
    freeGrant: SIGNUP_GRANT,
    // The plan the account switches to at period end (scheduled downgrade), or null.
    pendingPlan: uc?.pending_plan || null,
    // Every paid plan the change-plan / checkout UI can offer, cheapest first.
    plans: PAID_PLAN_IDS.map((id) => ({
      id,
      label: PLANS[id].label,
      credits: PLANS[id].monthlyGrant,
      priceUsd: PLANS[id].priceUsd,
    })),
    // Kept for back-compat with the single-plan client.
    pro: { credits: PLANS.pro.credits, priceUsd: PLANS.pro.priceUsd },
    topup: { perCreditUsd: TOPUP_PER_CREDIT_USD, minUsd: TOPUP_MIN_USD, presets: TOPUP_PRESETS_USD },
  });
}
