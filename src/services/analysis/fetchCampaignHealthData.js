/**
 * Shared data fetcher for campaign health, diagnoses, actions, and evaluations.
 * Used by buildCampaignContext (markdown for chat) and the health API route (JSON).
 */

export async function fetchCampaignHealthData(supabase, userId, campaignIds) {
  if (!campaignIds?.length) return {};

  const [healthResult, diagnosisResult, actionsResult, evalsResult] = await Promise.all([
    // campaign_health_scores is append-only (no unique key) — order newest-first
    // so the per-campaign `.find` below resolves to the latest evaluation.
    supabase.from("campaign_health_scores").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds)
      .order("computed_at", { ascending: false }),
    supabase.from("diagnosis_results").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds).eq("status", "pending")
      .order("created_at", { ascending: false }).limit(50),
    supabase.from("lifecycle_actions").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds).eq("status", "pending")
      .order("created_at", { ascending: false }).limit(50),
    supabase.from("test_evaluations").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds)
      .order("evaluated_at", { ascending: false }).limit(25),
  ]);

  const healthRows = healthResult.data || [];
  const diagnosisRows = diagnosisResult.data || [];
  const actionRows = actionsResult.data || [];
  const evalRows = evalsResult.data || [];

  const result = {};
  for (const id of campaignIds) {
    result[id] = {
      health: healthRows.find((h) => h.campaign_id === id) || null,
      diagnoses: diagnosisRows.filter((d) => d.campaign_id === id),
      actions: actionRows.filter((a) => a.campaign_id === id),
      evaluations: evalRows.filter((e) => e.campaign_id === id),
    };
  }
  return result;
}
