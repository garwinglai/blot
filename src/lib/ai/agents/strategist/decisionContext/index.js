/**
 * decisionContext — Blot's strategist brief, computed deterministically per
 * turn. Three layers:
 *
 *   1. current_state — what the user has today (inputs)
 *   2. feasibility   — what's mathematically possible given current state
 *   3. recommendation — what Blot recommends + upgrade paths + restraints
 *
 * The LLM receives this as analytical context and ARTICULATES the
 * recommendation as a structured plan. It does NOT make the strategy from
 * scratch.
 *
 * Pure synchronous compute — no I/O. Inputs already loaded into context.
 */

import { buildCurrentState } from "./currentState";
import { buildFeasibility } from "./feasibility";
import { buildRecommendation } from "./recommendation";
export { PROJECTION_SOURCES, normalizeProjectionSource, sourceConfidence } from "./sources";

/**
 * @param {Object} args
 * @param {Object} args.workingDraft - persisted strategist working_draft
 * @param {Object} args.contextSnapshot - fresh context_snapshot from loadStrategistContext
 * @param {Object} args.budgetRecommendation - output of computeBudgetRecommendation
 * @returns {Object} the three-layer decision_context
 */
export function computeDecisionContext({ workingDraft, contextSnapshot, budgetRecommendation }) {
  const current_state = buildCurrentState({ workingDraft, contextSnapshot });
  const feasibility = buildFeasibility({ currentState: current_state, budgetRecommendation });
  const recommendation = buildRecommendation({ currentState: current_state, feasibility });

  // Compact debug log — sanity check at runtime, not a dump of every field.
  console.log("[strategist:decision_context]");
  console.dir({
    has_product: !!current_state.product,
    has_budget: !!current_state.budget_intent,
    catalog_available: !!current_state.catalog?.has_catalog,
    audience_state: current_state.audience?.list_state || "none",
    sustainable_counts: Object.fromEntries(
      Object.entries(feasibility.sustainable_ad_set_counts).map(([k, v]) => [k, v.count])
    ),
    primary: {
      delivery_type: recommendation.primary_path?.delivery_type,
      optimization_event: recommendation.primary_path?.optimization_event,
      ad_set_count: recommendation.primary_path?.ad_set_count,
      profitable: recommendation.primary_path?.profitable_at_target,
      projected_source: recommendation.primary_path?.expected_outcome?.source,
      projected_cpa_cents: recommendation.primary_path?.expected_outcome?.projected_cpa_cents,
    },
    upgrade_paths_count: recommendation.upgrade_paths?.length,
    restraints_count: recommendation.restraint_reasons?.length,
  }, { depth: null, colors: true });

  return { current_state, feasibility, recommendation };
}
