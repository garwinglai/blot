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
// from reason() and a DB row.
//
// ⚠️ THE TWO SIDES KEEP fact_key IN DIFFERENT PLACES, which is why this reads both. An advisory
// from reason() carries it top-level. A DB row has a top-level `fact_key` COLUMN too — but that
// column is written only when the owner ANSWERS (recordAnalysisOutcome), so on an open,
// unanswered question it is null while the model's declaration sits in `signal_data.fact_key`.
// Reading only the column meant the two sides keyed differently for exactly the durable-question
// case this function exists for: a re-emitted question keyed `fact:lead_close_rate` against an
// open row keyed by its title, matched nothing, and inserted a duplicate card. Verified null-vs-
// declared on live rows 2026-08-26 (the campaign kept its card via `worklist` that run, so the
// duplicate never fired — the backstop was broken silently).
export function ledgerDedupeKey({ fact_key, signal_data, title }) {
  const declared = fact_key || signal_data?.fact_key;
  if (declared) return `fact:${declared}`;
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
      // Blot's recommended answer, pre-filled on the card (a goal it proposes, say).
      ...(a.suggested_value > 0 ? { suggested_value: a.suggested_value } : {}),
      ...(a.monitor ? { monitor: a.monitor } : {}),
      // WHICH page a page fix is about. Still load-bearing: findPriorDestinationCheck matches on
      // it to void a stale read once the owner says they fixed that page. The screenshot-section
      // coordinate that used to sit beside it went with the viewer that rendered it.
      ...(a.page_url ? { page_url: a.page_url } : {}),
      /**
       * The stored read this fix came out of.
       *
       * ⚠️ THIS IS WHAT MAKES A PAGE CARD MORE THAN A SENTENCE. With it, the card can open the full
       * analysis, and the chat the owner opens from it gets the actual findings injected
       * (assembleLandingContext) instead of a title — so Blot discusses what was found rather than
       * reconstructing it. Resolved in analyzeCampaign by matching page_url against the audits this
       * run stored; the model never supplies it, because an invented id renders a button that opens
       * nothing.
       */
      ...(a.page_audit_id ? { page_audit_id: a.page_audit_id } : {}),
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
