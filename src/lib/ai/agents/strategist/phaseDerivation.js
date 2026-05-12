/**
 * Phase derivation — deterministic function over working_draft state.
 * Recomputed every turn; idempotent across conversation history. Drives
 * prompt-injected phase context + tool gating in the strategist agent.
 *
 * Phases:
 *   gather           — HARD blockers remain OR LLM strategist hasn't articulated a plan yet
 *   warnings_review  — all HARD filled, plan articulated, soft warnings exist & not yet acknowledged
 *   plan_review      — all HARD filled, plan articulated, no warnings (or acknowledged), not yet proposed
 *   emit             — user clicked Propose (proposed_at set)
 */

import { hasHardGaps } from "./gapClassifier";

/** @typedef {"gather" | "warnings_review" | "plan_review" | "emit"} Phase */

/**
 * @param {Object | null} draft — working_draft (null on first turn)
 * @param {Object} [contextSnapshot] — fresh-loaded context, threaded through
 *   to gap classifier so AOV/margin/pixel resolve from live brand_kit/meta
 *   rather than stale draft.context_snapshot.
 * @returns {Phase}
 */
export function derivePhase(draft, contextSnapshot) {
  let phase;
  let reason;

  if (!draft) { phase = "gather"; reason = "no_draft"; }
  else if (draft.user_inputs?.proposed_at) { phase = "emit"; reason = "user_committed"; }
  else if (hasHardGaps(draft, contextSnapshot)) { phase = "gather"; reason = "hard_gaps_remain"; }
  else if (!draft.blot_decisions?.proposed_plan) { phase = "gather"; reason = "no_proposed_plan"; }
  else {
    const warnings = draft.blot_decisions?.soft_warnings || [];
    const acknowledged = !!draft.user_inputs?.warnings_acknowledged_at;
    if (warnings.length > 0 && !acknowledged) { phase = "warnings_review"; reason = `${warnings.length}_warnings_pending`; }
    else { phase = "plan_review"; reason = "ready_to_propose"; }
  }
  console.log("[strategist:phase]", phase, "—", reason);
  return phase;
}
