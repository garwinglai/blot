/**
 * Fetch all metric data for a single campaign (last 30 days).
 * Single fetch point used by both scoring and diagnosis.
 */

export async function fetchCampaignData(adminClient, userId, campaignId) {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const since = thirtyDaysAgo.toISOString().split("T")[0];

  const [coreResult, breakdownResult, funnelResult] = await Promise.all([
    adminClient
      .from("campaign_metrics_daily")
      .select("*")
      .eq("user_id", userId)
      .eq("campaign_id", campaignId)
      .gte("date", since)
      .order("date", { ascending: true }),
    adminClient
      .from("campaign_metrics_breakdowns")
      .select("*")
      .eq("user_id", userId)
      .eq("entity_id", campaignId)
      .gte("date", since),
    adminClient
      .from("campaign_funnel_daily")
      .select("*")
      .eq("user_id", userId)
      .eq("campaign_id", campaignId)
      .gte("date", since)
      .order("date", { ascending: true }),
  ]);

  return {
    coreMetrics: coreResult.data || [],
    breakdowns: breakdownResult.data || [],
    funnelData: funnelResult.data || [],
  };
}
