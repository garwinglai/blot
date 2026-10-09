/**
 * Shared data fetcher for campaign health, diagnoses, actions, and evaluations.
 * Used by buildCampaignContext (markdown for chat) and the health API route (JSON).
 */

export async function fetchCampaignHealthData(supabase, userId, campaignIds) {
  if (!campaignIds?.length) return {};

  const [healthResult, diagnosisResult, actionsResult, dismissedResult, evalsResult, ledgerResult, ledgerDismissedResult, completedActionsResult, completedLedgerResult, checksResult] = await Promise.all([
    // campaign_health_scores is append-only (no unique key) — order newest-first
    // so the per-campaign `.find` below resolves to the latest evaluation.
    supabase.from("campaign_health_scores").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds)
      .order("computed_at", { ascending: false }),
    supabase.from("diagnosis_results").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds).eq("status", "pending")
      .order("created_at", { ascending: false }).limit(50),
    // The LIVE worklist — pending moves only. Completed/cleared ones move to their own history
    // list below so the active board stays actionable and can be ranked cleanly by priority.
    supabase.from("lifecycle_actions").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds).eq("status", "pending")
      .order("created_at", { ascending: false }).limit(50),
    // Moves the owner passed on ("Not now"). Kept as a separate history list (rendered in a
    // collapsed "Dismissed" section), newest-first, so the owner can revisit what they declined.
    supabase.from("lifecycle_actions").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds).eq("status", "dismissed")
      .order("created_at", { ascending: false }).limit(25),
    supabase.from("test_evaluations").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds)
      .order("evaluated_at", { ascending: false }).limit(25),
    // The LIVE worklist — open ledger items (checks/questions/manual tasks) only.
    supabase.from("analysis_ledger").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds).eq("status", "open")
      .order("created_at", { ascending: false }).limit(50),
    // Ledger items the owner passed on — collapsed "Dismissed" history, newest-first.
    supabase.from("analysis_ledger").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds).eq("status", "dismissed")
      .order("created_at", { ascending: false }).limit(25),
    // Completed MOVES — executed on Meta, or auto-cleared because Blot's latest read resolved
    // them (metric recovered). Collapsed "Completed" history, mirroring Dismissed.
    supabase.from("lifecycle_actions").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds).in("status", ["executed", "cleared"])
      .order("created_at", { ascending: false }).limit(25),
    // Completed LEDGER items — the owner answered a question / finished a task, or Blot cleared it.
    supabase.from("analysis_ledger").select("*")
      .eq("user_id", userId).in("campaign_id", campaignIds).in("status", ["answered", "completed", "cleared"])
      .order("created_at", { ascending: false }).limit(25),
    // Quiet morning checks, newest first. The report shows the ones since its latest full read;
    // a check that asked for a full read is answered by that read, so it is not shown.
    supabase.from("campaign_morning_checks").select("id, campaign_id, checked_at, note, verdict")
      .eq("user_id", userId).in("campaign_id", campaignIds).eq("asked_for_full_read", false)
      .order("checked_at", { ascending: false }).limit(60),
  ]);

  const healthRows = healthResult.data || [];
  const diagnosisRows = diagnosisResult.data || [];
  const actionRows = actionsResult.data || [];
  const dismissedRows = dismissedResult.data || [];
  const evalRows = evalsResult.data || [];
  const ledgerRows = ledgerResult.data || [];
  const ledgerDismissedRows = ledgerDismissedResult.data || [];
  const completedActionRows = completedActionsResult.data || [];
  const completedLedgerRows = completedLedgerResult.data || [];
  const checkRows = checksResult.data || [];

  const result = {};
  for (const id of campaignIds) {
    const campaignHealth = healthRows.filter((h) => h.campaign_id === id);
    result[id] = {
      health: campaignHealth[0] || null, // newest (healthRows is computed_at DESC)
      diagnoses: diagnosisRows.filter((d) => d.campaign_id === id),
      actions: actionRows.filter((a) => a.campaign_id === id),
      dismissed: dismissedRows.filter((a) => a.campaign_id === id),
      evaluations: evalRows.filter((e) => e.campaign_id === id),
      ledger: ledgerRows.filter((l) => l.campaign_id === id),
      ledgerDismissed: ledgerDismissedRows.filter((l) => l.campaign_id === id),
      completed: completedActionRows.filter((a) => a.campaign_id === id),
      ledgerCompleted: completedLedgerRows.filter((l) => l.campaign_id === id),
      // Lightweight list of past analyses (newest first) for the report's history dropdown. The
      // full read for a picked one is fetched on demand (GET /api/campaigns/analysis/[id]).
      // Morning checks since the latest full read: "today's check" sits above that read.
      morningChecks: checkRows.filter((c) => c.campaign_id === id
        && (!campaignHealth[0]?.computed_at || Date.parse(c.checked_at) > Date.parse(campaignHealth[0].computed_at))),
      analysisHistory: campaignHealth.slice(0, 30).map((h) => ({
        id: h.id,
        computed_at: h.computed_at,
        composite_health: h.composite_health,
      })),
    };
  }
  return result;
}
