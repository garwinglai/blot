/**
 * Phase derivation — deterministic function over working_draft state.
 * Recomputed every turn; idempotent across conversation history. Drives
 * prompt-injected phase context + tool gating in the strategist agent.
 *
 * Phases:
 *   gather                  — HARD blockers remain
 *   warnings_review         — all HARD filled, soft warnings exist & not yet acknowledged
 *   recommendations_review  — all HARD filled, warnings acknowledged (or none), SOFT/INFO
 *                             gaps surface in the recommendations card, user hasn't
 *                             clicked Proceed yet. Plan generation is GATED here so
 *                             panel-driven fixes feed the latest context into the plan.
 *   plan_review             — recommendations acknowledged (or none), plan articulated,
 *                             not yet proposed
 *   emit                    — user clicked Propose (proposed_at set)
 */

import { classifyGaps, hasHardGaps } from "./gapClassifier";

/** @typedef {"gather" | "warnings_review" | "recommendations_review" | "plan_review" | "emit"} Phase */

/**
 * @param {Object | null} draft — working_draft (null on first turn)
 * @param {Object} [contextSnapshot] — fresh-loaded context, threaded through
 *   to gap classifier so AOV/margin/pixel resolve from live brand_kit/meta
 *   rather than stale draft.context_snapshot.
 * @param {Object} [precomputedGaps] — optional classifyGaps() output. When
 *   passed, derivePhase skips its internal hasHardGaps→classifyGaps call,
 *   which prevents a duplicate [strategist:gaps] log AND saves ~5ms per
 *   call. Callers that already computed gaps for the same draft should
 *   pass it; correctness is identical since classifyGaps is pure.
 * @returns {Phase}
 */
export function derivePhase(draft, contextSnapshot, precomputedGaps = null) {
  let phase;
  let reason;

  // Resolve gaps once. We need both the hard count (gate gather) and the
  // soft/info counts (gate recommendations_review), so classifying once and
  // reading both is cheaper than two passes through hasHardGaps + a second
  // classify later.
  const gaps = precomputedGaps || (draft ? classifyGaps(draft, contextSnapshot) : null);
  const hardGapsRemain = gaps ? gaps.hard.length > 0 : false;

  if (!draft) { phase = "gather"; reason = "no_draft"; }
  else if (draft.user_inputs?.proposed_at) { phase = "emit"; reason = "user_committed"; }
  else if (hardGapsRemain) { phase = "gather"; reason = "hard_gaps_remain"; }
  else {
    const warnings = draft.blot_decisions?.soft_warnings || [];
    const warningsAcked = !!draft.user_inputs?.warnings_acknowledged_at;
    if (warnings.length > 0 && !warningsAcked) {
      phase = "warnings_review"; reason = `${warnings.length}_warnings_pending`;
    } else {
      const hasRecommendations = gaps && ((gaps.soft?.length || 0) + (gaps.info?.length || 0) > 0);
      const recsAcked = !!draft.user_inputs?.recommendations_acknowledged_at;
      if (hasRecommendations && !recsAcked) {
        phase = "recommendations_review"; reason = `${gaps.soft.length}soft_${gaps.info.length}info_pending`;
      } else if (!draft.blot_decisions?.proposed_plan) {
        // No recommendations to ack (or already acked) and plan not yet
        // generated. Phase is plan_review; the runner generates the plan
        // this turn and emits the review card.
        phase = "plan_review"; reason = "plan_pending_generation";
      } else {
        phase = "plan_review"; reason = "ready_to_propose";
      }
    }
  }
  console.log("[strategist:phase]", phase, "—", reason);
  return phase;
}

// Re-exported so callers that need to gate "did the user already see this
// recommendations payload?" can do it without re-classifying. Used by
// runStrategist to clear stale acks when the gap set materially changes.
export function recommendationsAckIsStale(draft, currentGaps) {
  if (!draft?.user_inputs?.recommendations_acknowledged_at) return false;
  if (!currentGaps) return false;
  // We don't track WHICH gaps were acked — only that ack happened. If a
  // new SOFT gap appears after ack (e.g. user changed a setting and a new
  // recommendation surfaced), we want to re-prompt. Heuristic: stale when
  // the post-ack soft set is non-empty AND contains a field that wasn't
  // already nudgeable when the ack was stamped. Without that history, the
  // safer policy is: never auto-stale. Caller-side resets handle it.
  return false;
}
