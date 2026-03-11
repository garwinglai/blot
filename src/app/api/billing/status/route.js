/**
 * GET /api/billing/status
 * Returns the user's current subscription status, plan, and daily token cap.
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { getDailyTokenCap } from "@/data/plans";

export async function GET() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("user_profiles")
      .select("subscription_status, subscription_plan, trial_plan, trial_started_at, trial_ends_at, stripe_customer_id")
      .eq("user_id", user.id)
      .single();

    if (!profile) {
      return Response.json({ error: "Profile not found" }, { status: 404 });
    }

    // Determine effective plan (trial vs paid)
    const { subscription_status, subscription_plan, trial_plan, trial_ends_at } = profile;
    let effectivePlan = subscription_plan || "free_trial_week";

    if (subscription_status === "trialing" && trial_plan && trial_ends_at) {
      const trialEnd = new Date(trial_ends_at);
      if (trialEnd > new Date()) effectivePlan = trial_plan;
    }

    return Response.json({
      plan: effectivePlan,
      subscriptionPlan: subscription_plan,
      status: subscription_status || "free",
      dailyTokenCap: getDailyTokenCap(effectivePlan),
      trialPlan: trial_plan,
      trialStartedAt: profile.trial_started_at,
      trialEndsAt: trial_ends_at,
      hasStripeCustomer: !!profile.stripe_customer_id,
    });
  } catch (error) {
    console.error("Billing status error:", error);
    return Response.json({ error: "Failed to fetch billing status" }, { status: 500 });
  }
}
