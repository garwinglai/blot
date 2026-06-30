/**
 * Shared data fetcher for campaign health, diagnoses, actions, and evaluations.
 * Used by buildCampaignContext (markdown for chat) and the health API route (JSON).
 */

export async function fetchCampaignHealthData(supabase, userId, campaignIds) {
  if (!campaignIds?.length) return {};

  // Pending recommendations PLUS recently-executed ones (last 7 days), so a card the owner just
  // acted on stays visible as complete (checkmark) instead of vanishing the moment it executes.
  // Date-only bound keeps the value safe inside PostgREST's .or() filter grammar.
  const executedSince = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);

  const [healthResult, diagnosisResult, actionsResult, dismissedResult, evalsResult, ledgerResult, ledgerDismissedResult] = await Promise.all([
    // campaign_health_scores is append-only (no unique key) — order newest-first
    // so the per-campaign `.find` below resolves to the latest evaluation.
    supabase.from("campaign_health_scores").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds)
      .order("computed_at", { ascending: false }),
    supabase.from("diagnosis_results").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds).eq("status", "pending")
      .order("created_at", { ascending: false }).limit(50),
    supabase.from("lifecycle_actions").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds)
      .or(`status.eq.pending,and(status.eq.executed,executed_at.gte.${executedSince})`)
      .order("created_at", { ascending: false }).limit(50),
    // Moves the owner passed on ("Not now"). Kept as a separate history list (rendered in a
    // collapsed "Dismissed" section), newest-first, so the owner can revisit what they declined.
    supabase.from("lifecycle_actions").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds).eq("status", "dismissed")
      .order("created_at", { ascending: false }).limit(25),
    supabase.from("test_evaluations").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds)
      .order("evaluated_at", { ascending: false }).limit(25),
    // Open ledger items (checks/questions/manual tasks) PLUS recently-resolved ones
    // (answered/completed in the last 7 days), so a card the owner just resolved stays
    // visible as complete (green check) before it ages out — same window as executed actions.
    supabase.from("analysis_ledger").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds)
      .or(`status.eq.open,and(status.in.(answered,completed),resolved_at.gte.${executedSince})`)
      .order("created_at", { ascending: false }).limit(50),
    // Ledger items the owner passed on — collapsed "Dismissed" history, newest-first.
    supabase.from("analysis_ledger").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds).eq("status", "dismissed")
      .order("created_at", { ascending: false }).limit(25),
  ]);

  const healthRows = healthResult.data || [];
  const diagnosisRows = diagnosisResult.data || [];
  const actionRows = actionsResult.data || [];
  const dismissedRows = dismissedResult.data || [];
  const evalRows = evalsResult.data || [];
  const ledgerRows = ledgerResult.data || [];
  const ledgerDismissedRows = ledgerDismissedResult.data || [];

  const result = {};
  for (const id of campaignIds) {
    result[id] = {
      health: healthRows.find((h) => h.campaign_id === id) || null,
      diagnoses: diagnosisRows.filter((d) => d.campaign_id === id),
      actions: actionRows.filter((a) => a.campaign_id === id),
      dismissed: dismissedRows.filter((a) => a.campaign_id === id),
      evaluations: evalRows.filter((e) => e.campaign_id === id),
      ledger: ledgerRows.filter((l) => l.campaign_id === id),
      ledgerDismissed: ledgerDismissedRows.filter((l) => l.campaign_id === id),
    };
  }
  return result;
}
