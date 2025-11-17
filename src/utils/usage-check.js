import { createClient } from "@/utils/supabase/server";
import { PLAN_LIMITS } from "@/constants/plans";

/**
 * Check if user has exceeded their monthly token limit
 * @param {string} userId - User ID
 * @returns {Promise<Object>} Usage check result
 */
export async function checkUsageLimit(userId) {
  const supabase = await createClient();

  // Get user's current plan and limit
  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("subscription_plan, monthly_token_limit, subscription_status")
    .eq("user_id", userId)
    .single();

  if (profileError || !profile) {
    console.error("Error fetching user profile:", profileError);
    // Default to free tier
    const limit = PLAN_LIMITS.free;
    return {
      allowed: false,
      currentUsage: 0,
      limit,
      remaining: 0,
      plan: "free",
      error: "Could not fetch user profile",
    };
  }

  // Determine limit
  const plan = profile.subscription_plan || "free";
  const limit = profile.monthly_token_limit || PLAN_LIMITS[plan] || PLAN_LIMITS.free;

  // Check if subscription is active (free tier is always "active" for our purposes)
  const isActive = plan === "free" || profile.subscription_status === "active";

  if (!isActive) {
    return {
      allowed: false,
      currentUsage: 0,
      limit,
      remaining: 0,
      plan,
      error: "Subscription is not active",
    };
  }

  // Get current month's usage
  const { data: usageData, error: usageError } = await supabase.rpc(
    "get_current_period_usage",
    { p_user_id: userId }
  );

  if (usageError) {
    console.error("Error fetching usage:", usageError);
    // Default to allowing if we can't check (fail open, but log it)
    return {
      allowed: true,
      currentUsage: 0,
      limit,
      remaining: limit,
      plan,
      warning: "Could not fetch usage data",
    };
  }

  const currentUsage = usageData?.[0]?.total_tokens || 0;
  const remaining = Math.max(0, limit - currentUsage);
  const allowed = currentUsage < limit;

  return {
    allowed,
    currentUsage,
    limit,
    remaining,
    plan,
    percentage: (currentUsage / limit) * 100,
  };
}

