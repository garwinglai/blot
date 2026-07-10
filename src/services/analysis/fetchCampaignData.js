/**
 * Fetch all metric data for a single campaign (last 30 days).
 * Single fetch point used by both scoring and diagnosis.
 *
 * v5 (Phase D): the select("*") below now also returns the 8 v5 funnel
 * columns (video_3_sec_watched, video_thruplay_watched, video_p25/50/75/95,
 * outbound_clicks, unique_outbound_clicks) on both campaign_metrics_daily
 * and campaign_funnel_daily — landed by Phase A migrations and populated
 * by Phase D's transformMetrics extensions. Existing readers destructure
 * specific keys so the additions ride along silently. No read-shape change.
 *
 * Note: master Section 25 wire-map names this "fetchCampaignHealthData.js";
 * that file separately exists and reads aggregated tables (health scores,
 * diagnoses, lifecycle actions, evaluations) — none got the new v5 columns.
 * The wire-map intent ("EXTEND with new column reads") matches THIS file.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §18, §25 wire-map | confidence: HIGH.
 */

export async function fetchCampaignData(adminClient, userId, campaignId) {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const since = thirtyDaysAgo.toISOString().split("T")[0];

  const [coreResult, breakdownResult, funnelResult] = await Promise.all([
    adminClient
      .from("campaign_metrics_daily")
      .select("*")
      // Campaign-grain only: the ledger now also holds adset + ad rows for this
      // campaign_id, so without this filter the series would triple-count.
      .eq("user_id", userId)
      .eq("campaign_id", campaignId)
      .eq("entity_type", "campaign")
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
