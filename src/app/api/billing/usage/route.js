/**
 * GET /api/billing/usage?days=14
 * Returns daily usage data for the current user (today + history for chart).
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { getDailyTokenCap } from "@/data/plans";

export async function GET(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const days = Math.min(parseInt(searchParams.get("days") || "14", 10), 90);

    // Fetch profile for plan info
    const { data: profile } = await supabase
      .from("user_profiles")
      .select("subscription_status, subscription_plan, trial_plan, trial_ends_at")
      .eq("user_id", user.id)
      .single();

    let effectivePlan = profile?.subscription_plan || "free_trial_week";
    if (profile?.subscription_status === "trialing" && profile?.trial_plan && profile?.trial_ends_at) {
      const trialEnd = new Date(profile.trial_ends_at);
      if (trialEnd > new Date()) effectivePlan = profile.trial_plan;
    }

    const cap = getDailyTokenCap(effectivePlan);

    // Fetch today's usage and history in parallel
    const [todayResult, historyResult] = await Promise.all([
      supabase.rpc("get_daily_usage", { p_user_id: user.id }),
      supabase.rpc("get_usage_history", { p_user_id: user.id, p_days: days }),
    ]);

    const todayUsed = todayResult.data?.[0]?.token_usage ?? 0;

    const history = (historyResult.data || []).map((row) => ({
      date: row.date,
      used: row.token_usage,
      cap,
    }));

    return Response.json({
      today: {
        used: todayUsed,
        cap,
        percentage: cap > 0 ? Math.round((todayUsed / cap) * 100) : 0,
      },
      history,
      plan: effectivePlan,
    });
  } catch (error) {
    console.error("Usage API error:", error);
    return Response.json({ error: "Failed to fetch usage data" }, { status: 500 });
  }
}
