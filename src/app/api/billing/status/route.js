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
  BILLING_INTERVALS,
  MIN_SEMIANNUAL_SAVINGS_PCT,
  priceOptionFor,
  intervalForStripePrice,
  planForStripePrice,
  canPurchaseCredits,
  TRIAL_GRANT,
  REFERRAL_REWARD,
  REFERRAL_FRIEND_REWARD,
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

  // Two DIFFERENT dates, and conflating them is the bug this shape exists to
  // prevent:
  //   periodEnd — when the expiring plan credits reset. Always ~1 month out.
  //   renewsOn  — when Stripe next charges (and when a cancellation takes effect).
  //               Same as periodEnd on monthly, up to 6 months later on semi-annual.
  // renewsOn is sourced LIVE from Stripe because the stored value can lag a missed
  // webhook. periodEnd stays the DB's credit cycle, which only the grant path moves.
  let periodEnd = uc?.period_end || null;
  let renewsOn = uc?.period_end || null;
  let interval = "monthly";
  // A switch scheduled for period end. Read from the Stripe SCHEDULE rather than
  // our pending_plan column, because the column can only describe a TIER change —
  // an interval-only switch (bi-annual → monthly) changes no plan and would be
  // invisible. The schedule is the source of truth for both.
  let pendingPlan = uc?.pending_plan || null;
  let pendingInterval = null;
  const activeSub =
    uc?.stripe_subscription_id &&
    ["active", "canceling", "past_due"].includes(uc?.subscription_status);

  // ⚠️ STARTED HERE, AWAITED AFTER STRIPE, AND THAT ORDER IS THE POINT. This rpc
  // needs nothing but `period_start` from the query above — it was simply written
  // below the Stripe block and so ran after it, making a subscriber's request
  // auth → db → stripe → stripe → rpc, five round trips nose to tail, on a
  // response two surfaces block their first paint on. Nothing here reads the rpc
  // until after the Stripe work, so it may as well be in flight during it.
  const purchasedSpentPromise = supabase.rpc("purchased_rollover_spent", {
    p_user_id: user.id,
    p_since: uc?.period_start || null,
  });

  if (activeSub) {
    try {
      const stripe = getStripe();
      const sub = await stripe.subscriptions.retrieve(uc.stripe_subscription_id);
      // Stripe's 2025+ API moved current_period_end off the subscription onto each
      // item; fall back to the top-level field for older API versions.
      const item = sub?.items?.data?.[0];
      const end = item?.current_period_end ?? sub?.current_period_end;
      interval = intervalForStripePrice(item?.price?.id) || sub?.metadata?.interval || "monthly";
      if (end) {
        renewsOn = new Date(end * 1000).toISOString();
        // Monthly only: billing date and credit reset are the same moment, so the
        // live value also self-heals a stale stored period_end.
        if (interval === "monthly") periodEnd = renewsOn;
      }

      if (sub?.schedule) {
        const scheduleId = typeof sub.schedule === "string" ? sub.schedule : sub.schedule.id;
        const schedule = await stripe.subscriptionSchedules.retrieve(scheduleId);
        const now = Math.floor(Date.now() / 1000);
        const next = schedule.phases?.find((p) => p.start_date > now);
        const nextPrice = next?.items?.[0]?.price;
        const priceId = typeof nextPrice === "string" ? nextPrice : nextPrice?.id;
        if (priceId) {
          // Only report what actually CHANGES, so the UI never announces a switch
          // to the plan or interval the user is already on.
          const p = planForStripePrice(priceId);
          const iv = intervalForStripePrice(priceId);
          pendingPlan = p && p !== (uc?.plan || "free") ? p : null;
          pendingInterval = iv && iv !== interval ? iv : null;
        }
      } else {
        // No schedule means nothing is pending, whatever the column says — it can
        // be left stale by a release that happened outside this app.
        pendingPlan = null;
      }
    } catch {
      /* keep the stored values */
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
  const { data: spent } = await purchasedSpentPromise;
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
    // Same rule the floating widget uses, so the billing page and the widget
    // never disagree about whether the offer is open — or about when it closes.
    refundRequested: !!uc?.refund_requested_at,
    periodEnd, // credits reset
    renewsOn, // Stripe charges / cancellation takes effect
    interval, // "monthly" | "semiannual"
    earlyBird: uc?.early_bird || false,
    // Defaults to true (matches the column default) so the toggle reflects the
    // live spend behavior even before the column exists / for legacy rows.
    autoSpendPurchased: uc?.auto_spend_purchased ?? true,
    referralReward: REFERRAL_REWARD,
    referralFriendReward: REFERRAL_FRIEND_REWARD,
    referralLink: `${appUrl()}/?ref=${user.id}`,
    freeGrant: TRIAL_GRANT,
    // What the account switches to at period end, resolved from the Stripe
    // schedule. Either may be null — a tier switch, an interval switch, or both.
    pendingPlan,
    pendingInterval,
    // Every paid plan the change-plan / checkout UI can offer, cheapest first.
    // `credits` is per MONTH on every interval — that's the whole point of the
    // credit cycle being separate from billing. `options` carries the per-interval
    // pricing (charge, crossed-out list price, per-month, savings) so the UI never
    // does price math of its own. An interval with no Stripe price configured is
    // omitted, so the toggle can hide itself rather than 503 at checkout.
    plans: PAID_PLAN_IDS.map((id) => ({
      id,
      label: PLANS[id].label,
      credits: PLANS[id].monthlyGrant,
      priceUsd: PLANS[id].priceUsd,
      options: Object.fromEntries(
        BILLING_INTERVALS.map((iv) => [iv, priceOptionFor(id, iv)])
          .filter(([, opt]) => opt?.stripePriceId)
          // Never ship a Stripe price id to the browser — the UI only needs numbers.
          .map(([iv, { stripePriceId, ...rest }]) => [iv, rest]),
      ),
    })),
    minSemiAnnualSavingsPct: MIN_SEMIANNUAL_SAVINGS_PCT,
    // Whether the "Add credits" surface should be offered at all. The SAME
    // predicate the checkout endpoint enforces, so the button and the charge can
    // never disagree about who is allowed to buy.
    canBuyCredits: canPurchaseCredits({
      plan: uc?.plan,
      subscriptionStatus: uc?.subscription_status,
    }),
    // Kept for back-compat with the single-plan client.
    pro: { credits: PLANS.pro.credits, priceUsd: PLANS.pro.priceUsd },
    topup: { perCreditUsd: TOPUP_PER_CREDIT_USD, minUsd: TOPUP_MIN_USD, presets: TOPUP_PRESETS_USD },
  });
}
