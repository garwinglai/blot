/**
 * Projection source labels for the decision_context.
 *
 * Every projected number (cost-per-event, CPA range) traces back to one of
 * these layers in the cascade. The label is surfaced in decision_context so
 * the LLM can articulate honestly: "$58 CPA based on 5 of your past Meta ad
 * sets" vs "$58 CPA based on AI estimate of training-data benchmarks".
 *
 * Layer order in priority (the cascade picks the first that resolves):
 *   0 — product_learnings: prior Blot campaigns on this exact product (best signal)
 *   1 — past Meta ad sets: user's past Meta history, AI- or rule-matched
 *   2 — Blot Network benchmarks: aggregated across Blot users (kicks in at scale)
 *   3 — funnel estimator: Claude's training-data estimate of CPM/CTR/CVR
 *   4 — funnel grounded: Tavily web fetch + Claude synthesis of real URLs
 */

export const PROJECTION_SOURCES = Object.freeze({
  LAYER_0_PRODUCT_LEARNINGS: "layer_0_product_learnings",
  LAYER_1_PAST_META_AD_SETS: "layer_1_past_meta_ad_sets",
  LAYER_1_CLEAN_SEGMENT: "layer_1_clean_segment",
  LAYER_1_PARTIAL_MATCH: "layer_1_partial_match",
  LAYER_2_BLOT_NETWORK: "layer_2_blot_network",
  LAYER_3_FUNNEL_ESTIMATOR: "layer_3_funnel_estimator",
  LAYER_4_FUNNEL_GROUNDED: "layer_4_funnel_grounded",
  PURE_MATH: "pure_math",  // for break_even, target_cpa — no projection needed
});

/**
 * Map a projection source to a confidence tier. Higher = more trustworthy.
 * Used by recommendation.js to weight which constraints to honor.
 */
export function sourceConfidence(source) {
  switch (source) {
    case PROJECTION_SOURCES.LAYER_0_PRODUCT_LEARNINGS: return "high";
    case PROJECTION_SOURCES.LAYER_1_CLEAN_SEGMENT:     return "high";
    case PROJECTION_SOURCES.LAYER_1_PAST_META_AD_SETS: return "moderate";
    case PROJECTION_SOURCES.LAYER_1_PARTIAL_MATCH:     return "moderate";
    case PROJECTION_SOURCES.LAYER_2_BLOT_NETWORK:      return "high";
    case PROJECTION_SOURCES.LAYER_3_FUNNEL_ESTIMATOR:  return "low";
    case PROJECTION_SOURCES.LAYER_4_FUNNEL_GROUNDED:   return "low";
    case PROJECTION_SOURCES.PURE_MATH:                 return "high";
    default: return "low";
  }
}

/**
 * Map a budget recommendation's projected_source string to PROJECTION_SOURCES.
 * The cascade in computeBudgetRecommendation outputs string labels; this
 * normalizes them to the constants the decision_context uses.
 */
export function normalizeProjectionSource(rawSource) {
  if (!rawSource) return null;
  switch (rawSource) {
    case "calibrated_past_campaigns":      return PROJECTION_SOURCES.LAYER_1_PAST_META_AD_SETS;
    case "relevance_matched_funnel":       return PROJECTION_SOURCES.LAYER_1_PAST_META_AD_SETS;
    case "relevance_matched_partial":      return PROJECTION_SOURCES.LAYER_1_PARTIAL_MATCH;
    case "funnel_estimator_sourced":       return PROJECTION_SOURCES.LAYER_3_FUNNEL_ESTIMATOR;
    case "funnel_estimator_grounded":      return PROJECTION_SOURCES.LAYER_4_FUNNEL_GROUNDED;
    case "benchmarks_funnel":              return PROJECTION_SOURCES.LAYER_3_FUNNEL_ESTIMATOR;
    case "benchmarks_published_cpa":       return PROJECTION_SOURCES.LAYER_3_FUNNEL_ESTIMATOR;
    default:
      // Phase 8/9 layers (added later)
      if (rawSource.startsWith("layer_0_")) return PROJECTION_SOURCES.LAYER_0_PRODUCT_LEARNINGS;
      if (rawSource.startsWith("layer_2_")) return PROJECTION_SOURCES.LAYER_2_BLOT_NETWORK;
      return null;
  }
}
