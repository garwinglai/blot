/**
 * Persist analysis-ledger items (the non-executable next-steps Blot surfaces:
 * checks, questions, manual tasks) to the analysis_ledger table.
 *
 * Mirrors lifecycleUpsert.js for the executable path. Each advisory the analyzer
 * emits becomes one `open` row Blot can track and feed forward — the owner answers
 * or marks it done in chat (record_analysis_outcome), and a captured number can
 * become a durable fact that feeds future analysis and the economics math.
 *
 * Prior-run OPEN rows are expired separately in analyzeCampaign.expireStaleOnDemand
 * (fresh worklist); resolved rows are never touched here.
 */

// The analyzer emits advisory.kind in the prompt vocabulary (check|question|
// manual_task); the table stores kind from the same set, with 'check' → 'advisory'
// (the generic non-question, non-task row). Anything unrecognized lands as 'advisory'.
function mapKind(kind) {
  if (kind === "question") return "question";
  if (kind === "manual_task") return "manual_task";
  return "advisory";
}

/**
 * Insert this run's advisories as fresh open ledger rows.
 * @param {object} adminClient - Supabase admin client (RLS bypass, matches cron writers)
 * @param {string} userId
 * @param {string} campaignId  - meta_campaign_id
 * @param {Array}  advisories  - analysis.advisories from reason() (may be empty)
 * @param {string} runAt       - ISO timestamp shared with the run's health row + moves
 * @returns {Promise<Array>} inserted rows ({ id, kind })
 */
export async function upsertLedgerItems(adminClient, userId, campaignId, advisories = [], runAt) {
  if (!advisories?.length) return [];

  const rows = advisories.map((a) => ({
    user_id: userId,
    campaign_id: campaignId,
    kind: mapKind(a.kind),
    title: a.title,
    detail: a.why || null,
    status: "open",
    // The fact this question is meant to capture rides in signal_data so the chat
    // tool can pre-fill fact_key/answer_kind when the owner answers. The value is
    // only written once the owner actually answers (record_analysis_outcome).
    signal_data: {
      source: "on_demand_report",
      analysis_at: runAt,
      ...(a.fact_key ? { fact_key: a.fact_key } : {}),
      ...(a.answer_kind ? { answer_kind: a.answer_kind } : {}),
      ...(a.monitor ? { monitor: a.monitor } : {}),
    },
  }));

  const { data: inserted, error } = await adminClient
    .from("analysis_ledger")
    .insert(rows)
    .select("id, kind");
  if (error) {
    console.error("[ledgerUpsert] analysis_ledger insert:", error.message);
    return [];
  }
  return inserted || [];
}
