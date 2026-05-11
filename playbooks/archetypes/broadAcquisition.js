/**
 * Archetype: BROAD_ACQUISITION
 *
 * The default 2026 Meta shape for ecom-DTC SALES campaigns: a single
 * Advantage+ Sales ad set with broad targeting plus a Lookalike signal when
 * customer data exists. Andromeda's creative-diversity reward favors many
 * ads inside one ad set over fragmenting into multiple audience tiers.
 *
 * This is the catch-all archetype — it fires when the user has acquisition
 * intent but doesn't qualify for BROAD_PLUS_RETENTION (cohort thin) and
 * isn't fully cold (some past data exists). Most ecom DTC users land here.
 *
 * Spec is wrapped around existing math: opt-event cascade lives in
 * computeOptimizationEventCascade; ads-per-ad-set in computeAdsPerAdSet;
 * learning floor in computeMinDailyBudgetForLearning.
 */

import { computeMinDailyBudgetForLearning } from "@/lib/ads/business/computeMinDailyBudgetForLearning";

const broadAcquisition = {
  name: "BROAD_ACQUISITION",
  display_name: "Advantage+ Sales (broad acquisition)",

  /**
   * BROAD_ACQUISITION is the default fallback. Always eligible; fit is medium
   * so that more specific archetypes (RETENTION, COLD_LAUNCH) win when their
   * gates pass.
   *
   * @param {Object} inputs — pre-marshaled by the selector
   * @returns {{ fit: number, eligible: boolean, reasoning: string }}
   */
  applicability(inputs) {
    // Soft check: budget should at minimum support the learning floor for
    // ONE ad set. Below that, COLD_LAUNCH's deeper opt-event fallback is
    // a better fit. We don't gate on this — selector handles ranking.
    const minDaily = computeMinDailyBudgetForLearning(inputs.target_cpa_cents, 50, 1.0);
    const budgetSupportsLearning = inputs.daily_budget_cents >= minDaily;

    return {
      fit: 0.5,
      eligible: true,
      reasoning: budgetSupportsLearning
        ? "Default ASC shape: 1 ad set, broad targeting + LAL signal if available, PURCHASE optimization."
        : `Budget below learning floor ($${Math.round(minDaily / 100)}/day for ${inputs.target_cpa_cents / 100} CPA) — Andromeda may not exit learning. Consider COLD_LAUNCH or higher budget.`,
    };
  },

  spec: {
    ad_set_count: 1,
    audience_signal_strategy: "LAL_IF_AVAILABLE",
    optimization_event_cascade: ["PURCHASE", "INITIATE_CHECKOUT", "ADD_TO_CART"],
    ads_per_ad_set_range: [10, 25],
    budget_split_pct: null,
    retention_eligible: false,
  },

  kill_rules: {
    ad_level: { spend_multiplier_no_conversion: 3.0, action: "pause" },
    creative_refresh: { frequency_threshold: 3.5, action: "refresh" },
    ad_set_level: { cpa_over_target_for_days: 7, multiplier: 1.5, action: "kill" },
  },
  refresh_cadence_days: 14,

  citations: [
    "Meta: Advantage+ Sales campaign best practices (2026)",
    "Meta: Creative diversity in Advantage+ — Andromeda model (2024)",
    "Meta: Learning phase — 50 events per ad set per 7 days",
  ],

  last_meta_review: "2026-05-07",
  meta_best_practice_version: "2026-Q2",
};

export default broadAcquisition;
