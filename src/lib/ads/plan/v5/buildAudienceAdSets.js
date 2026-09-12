/**
 * Build audience.ad_sets[] for v5 plan_data.
 *
 * Master Section 9: prospecting = Advantage+ ON + 1% LAL signal + past-cust
 * exclusion + age 18-65. Retention (when cohort gates pass) = direct past-cust
 * targeting + Advantage+ OFF. SAC rules applied inline on the v5 shape (the
 * existing applyConstraintRegime targets v4 only; we don't modify it).
 *
 * Per-ad-set bands (Path C, 2026-05-26): per master §7, prospecting and
 * retention have different expected bands (retargeting CTR ~1.6× prospecting,
 * CVR ~3.7×). We accept a `buildBandsForRole(role)` callback so each ad set
 * generates its own bands without coupling this builder to band-resolution
 * logic. Bands written under `expected_bands` (new unified shape) — kind-tagged
 * entries consumers filter by metric or kind.
 */

import { buildAudienceArchitecture } from "@/lib/ads/business/audienceStrategy";
import { splitDailyBudgetByCount } from "@/lib/ads/business/computeAdSetCount";

// Source: master Section 9 default age range | confidence: HIGH
const DEFAULT_AGE = Object.freeze({ min: 18, max: 65 });

function v5AdSet({ role, dailySpendCents, dailyBudgetCents, targeting, optimizationEvent, expectedBands, advantageAudience }) {
  const split = dailyBudgetCents > 0 ? Math.round((dailySpendCents / dailyBudgetCents) * 100) : 100;
  return {
    ad_set_id_local: `local_${role}`, role, budget_split_pct: split,
    expected_bands: expectedBands,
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

function bandsFor(role, buildBandsForRole, fallback) {
  if (typeof buildBandsForRole === "function") {
    const bands = buildBandsForRole(role);
    if (Array.isArray(bands)) return bands;
  }
  return fallback || [];
}

export function buildAudienceAdSets({
  adSetCount = 1,
  dailyBudgetCents = 0,
  geo = null,
  customerListAudiences = null,
  /**
   * ⚠️ THE RETENTION AUDIENCE MOST OF THESE OWNERS ACTUALLY HAVE. The arm below used to
   * require an uploaded customer list, which Meta wants ~1,000 matched rows for — so it
   * silently never appeared and Blot had no retargeting at all. A pixel with traffic is
   * the audience they do have. See retentionAudience.js for when it is worth the split.
   */
  pixelId = null,
  optimizationEvent = "PURCHASE",
  expectedBands = [],
  buildBandsForRole = null,
  constraintRegime = "STANDARD",
} = {}) {
  const split = splitDailyBudgetByCount(dailyBudgetCents, adSetCount);
  const adSets = [v5AdSet({
    role: "prospecting",
    dailySpendCents: adSetCount === 2 ? split.prospecting : dailyBudgetCents,
    dailyBudgetCents,
    targeting: buildAudienceArchitecture({ adSetRole: "prospecting", customerListAudiences, geo }),
    optimizationEvent,
    expectedBands: bandsFor("prospecting", buildBandsForRole, expectedBands),
    advantageAudience: true,
  })];

  const canRetarget = Boolean(customerListAudiences?.past_customers_audience_id) || Boolean(pixelId);
  if (adSetCount === 2 && canRetarget) {
    adSets.push(v5AdSet({
      role: "retention",
      dailySpendCents: split.retention,
      dailyBudgetCents,
      targeting: buildAudienceArchitecture({ adSetRole: "retention", customerListAudiences, geo, pixelId }),
      optimizationEvent,
      expectedBands: bandsFor("retargeting", buildBandsForRole, expectedBands),
      advantageAudience: false,
    }));
  }

  if (constraintRegime === "SPECIAL_AD_CATEGORY") return adSets.map(applySacToV5AdSet);
  return adSets;
}
