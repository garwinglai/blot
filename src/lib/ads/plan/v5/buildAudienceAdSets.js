/**
 * Build audience.ad_sets[] for v5 plan_data.
 *
 * Master Section 9: prospecting = Advantage+ ON + 1% LAL signal + past-cust
 * exclusion + age 18-65. Retention (when cohort gates pass) = direct past-cust
 * targeting + Advantage+ OFF. SAC rules applied inline on the v5 shape (the
 * existing applyConstraintRegime targets v4 only; we don't modify it).
 */

import { buildAudienceArchitecture } from "@/lib/ads/business/audienceStrategy";
import { splitDailyBudgetByCount } from "@/lib/ads/business/computeAdSetCount";

// Source: master Section 9 default age range | confidence: HIGH
const DEFAULT_AGE = Object.freeze({ min: 18, max: 65 });

function v5AdSet({ role, dailySpendCents, dailyBudgetCents, targeting, optimizationEvent, expectedFunnelBands, advantageAudience }) {
  const split = dailyBudgetCents > 0 ? Math.round((dailySpendCents / dailyBudgetCents) * 100) : 100;
  return {
    ad_set_id_local: `local_${role}`, role, budget_split_pct: split,
    expected_funnel_bands: expectedFunnelBands,
    targeting: { ...targeting, advantage_plus_audience: !!advantageAudience, age_range: { ...DEFAULT_AGE } },
    optimization_event: optimizationEvent,
    optimization_event_source: "computeOptimizationEventCascade",
  };
}

// Source: master Section 9 SAC — strip LAL, force Advantage+, clamp age | confidence: HIGH
function applySacToV5AdSet(adSet) {
  const t = adSet.targeting || {};
  return {
    ...adSet,
    targeting: {
      ...t,
      custom_audiences: (t.custom_audiences || []).filter((a) => a.role !== "lookalike_1pct"),
      advantage_plus_audience: true,
      age_range: { min: Math.max(18, t.age_range?.min || 18), max: Math.min(65, t.age_range?.max || 65) },
    },
  };
}

export function buildAudienceAdSets({
  adSetCount = 1,
  dailyBudgetCents = 0,
  geo = null,
  customerListAudiences = null,
  optimizationEvent = "PURCHASE",
  expectedFunnelBands = [],
  constraintRegime = "STANDARD",
} = {}) {
  const split = splitDailyBudgetByCount(dailyBudgetCents, adSetCount);
  const adSets = [v5AdSet({
    role: "prospecting",
    dailySpendCents: adSetCount === 2 ? split.prospecting : dailyBudgetCents,
    dailyBudgetCents,
    targeting: buildAudienceArchitecture({ adSetRole: "prospecting", customerListAudiences, geo }),
    optimizationEvent,
    expectedFunnelBands,
    advantageAudience: true,
  })];

  if (adSetCount === 2 && customerListAudiences?.past_customers_audience_id) {
    adSets.push(v5AdSet({
      role: "retention",
      dailySpendCents: split.retention,
      dailyBudgetCents,
      targeting: buildAudienceArchitecture({ adSetRole: "retention", customerListAudiences, geo }),
      optimizationEvent,
      expectedFunnelBands,
      advantageAudience: false,
    }));
  }

  if (constraintRegime === "SPECIAL_AD_CATEGORY") return adSets.map(applySacToV5AdSet);
  return adSets;
}
