/**
 * Build test_structure for v5 plan_data.
 *
 * Master Section 8: Option A (multi-ad single ad set) is v1 default.
 * Option B (multi-ad-set within ASC) unlocks at daily budget ≥ 3× learning
 * floor; Phase B never picks B — it surfaces in restraint[] instead.
 *
 * angles_under_test stays empty at draft. The angle backfill at
 * approve-creatives time (route handler) populates it from the user's
 * finalized cohort selections.
 */

import { computeAdsPerAdSet } from "@/lib/ads/business/computeAdsPerAdSet";
import { computeCreativeCapacity } from "@/lib/ads/business/creativeCapacity";

// Source: master Section 3 significance_thresholds (verbatim) | confidence: HIGH
const SIGNIFICANCE_THRESHOLDS = Object.freeze({
  p_value_max: 0.05,
  min_outperformance_pct: 15,
  min_impressions_per_variant: 500,
  min_conversions_per_variant: 25,
});

// Source: master Section 3 minimum_data_window (verbatim) | confidence: HIGH
const MIN_DATA_WINDOW = Object.freeze({
  min_days_before_evaluation: 3,
  force_decision_at_day: 5,
  min_events_for_winner_call: 25,
});

export function buildTestStructure({
  dailyBudgetCents = 0,
  durationDays = 14,
  targetCpaCents = 0,
  adSetCount = 1,
  optimizationEvent = "PURCHASE",
} = {}) {
  const dailyAdSetSpendCents = adSetCount > 0 ? Math.round(dailyBudgetCents / adSetCount) : dailyBudgetCents;
  const adsPerSet = computeAdsPerAdSet({ dailyAdSetSpendCents, targetCpaCents });
  const cap = computeCreativeCapacity({
    dailyBudgetCents,
    targetCpaCents: targetCpaCents || null,
    adSetCount,
    optimizationEvent,
    durationDays,
  });
  const adCount = adsPerSet * adSetCount;

  return {
    structure_option: "A_multi_ad_single_adset",
    campaign_count: 1,
    ad_set_count: adSetCount,
    ad_count: adCount,
    angles_planned: cap.suggested_angles,
    // Recommended ads-per-angle split. Computed inside creativeCapacity from
    // the same budget+CPA math but previously discarded — surfaced here so
    // Phase 1 can quote a concrete recommendation ("2 ads per angle so each
    // direction gets a fair test") instead of just raw totals.
    ads_per_angle: cap.variants_per_angle,
    // Confidence ("tight" | "moderate" | "high" | "estimated") on whether the
    // budget actually supports the recommended creative count. Surfaced so the
    // Phase 1 turn can flag tight budgets without re-deriving.
    confidence: cap.confidence,
    angles_under_test: [],
    significance_thresholds: { ...SIGNIFICANCE_THRESHOLDS },
    minimum_data_window: { ...MIN_DATA_WINDOW },
  };
}

// Exposed for restraint builder + tests
export function learningFloorCents(targetCpaCents) {
  // Master Section 8: 3 × target_cpa × 50 / 7 → daily floor for Option B unlock
  // Source: Meta learning phase requires ~50 events/week per ad set | confidence: HIGH
  if (!targetCpaCents || targetCpaCents <= 0) return 0;
  return Math.round((targetCpaCents * 50) / 7);
}
