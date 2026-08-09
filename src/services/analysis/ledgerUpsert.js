/**
 * Persist analysis-ledger items (the non-executable next-steps Blot surfaces:
 * checks, questions, manual tasks) to the analysis_ledger table.
 *
 * Mirrors lifecycleUpsert.js for the executable path. Each advisory the analyzer
 * emits becomes one `open` row Blot can track and feed forward — the owner answers
 * or marks it done in chat (record_analysis_outcome), and a captured number can
 * become a durable fact that feeds future analysis and the economics math.
 *
 * The worklist PERSISTS across reanalyses: an open item Blot keeps is re-ranked in
 * place (applyWorklistDecisions), so only genuinely NEW advisories are inserted here.
 * Resolved rows (answered/completed/dismissed/cleared) are never touched.
 */

// The analyzer emits advisory.kind in the prompt vocabulary (check|question|
// manual_task); the table stores kind from the same set, with 'check' → 'advisory'
// (the generic non-question, non-task row). Anything unrecognized lands as 'advisory'.
function mapKind(kind) {
  if (kind === "question") return "question";
  if (kind === "manual_task") return "manual_task";
  return "advisory";
}

// Natural key for a ledger item — a durable question keys on its fact_key (stable across
// runs), everything else on its normalized title. Lets a re-emitted advisory match the open
// card it continues so the persistent worklist doesn't duplicate it. Works on both an advisory
// from reason() and a DB row (both carry fact_key + title).
export function ledgerDedupeKey({ fact_key, title }) {
  if (fact_key) return `fact:${fact_key}`;
  return `title:${(title || "").trim().toLowerCase()}`;
}

/**
 * Insert this run's advisories as fresh open ledger rows.
 * @param {object} adminClient - Supabase admin client (RLS bypass, matches cron writers)
 * @param {string} userId
 * @param {string} campaignId  - meta_campaign_id
 * @param {Array}  advisories  - analysis.advisories from reason() (may be empty)
 * @param {string} runAt       - ISO timestamp shared with the run's health row + moves
 * @param {Set}    openKeys    - dedupe keys of the still-open items (skip re-emitted ones)
 * @returns {Promise<Array>} inserted rows ({ id, kind })
 */
export async function upsertLedgerItems(adminClient, userId, campaignId, advisories = [], runAt, openKeys = new Set()) {
  if (!advisories?.length) return [];

  // Only insert genuinely-new advisories: one Blot is keeping from a prior run is re-ranked in
  // place, not re-inserted, so skip any whose key already has an open card.
  const fresh = advisories.filter((a) => !openKeys.has(ledgerDedupeKey(a)));
  if (!fresh.length) return [];

  const rows = fresh.map((a) => ({
    user_id: userId,
    campaign_id: campaignId,
    kind: mapKind(a.kind),
    title: a.title,
    detail: a.why || null,
    status: "open",
    priority_rank: Number.isFinite(a.priority_rank) ? a.priority_rank : null,
    // The fact this question is meant to capture rides in signal_data so the chat
    // tool can pre-fill fact_key/answer_kind when the owner answers. The value is
    // only written once the owner actually answers (record_analysis_outcome).
    signal_data: {
      source: "on_demand_report",
      analysis_at: runAt,
      ...(a.fact_key ? { fact_key: a.fact_key } : {}),
      ...(a.answer_kind ? { answer_kind: a.answer_kind } : {}),
      ...(a.monitor ? { monitor: a.monitor } : {}),
      // Landing-page anchor for a page fix: which page, and which top-to-bottom screenshot
      // section it's about. Rides in signal_data (JSONB) so the card can later show the owner
      // the exact slice of their page without a schema change.
      ...(a.page_url ? { page_url: a.page_url } : {}),
      // The device the section number belongs to. Absent on rows written before both viewports
      // were read, which normalizeViewport reads as mobile — correct, that's all there was.
      ...(a.page_viewport ? { page_viewport: a.page_viewport } : {}),
      ...(Number.isFinite(a.page_section) ? { page_section: a.page_section } : {}),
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
