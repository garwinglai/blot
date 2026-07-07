/**
 * Shared ad set builder. All three objective builders (Sales / Leads / App)
 * use this to produce the per-ad-set portion of plan_data. Objective-specific
 * fields (optimization_goal, promoted_object, etc.) are passed in; this
 * helper handles the common shape.
 */

import { computeAdsPerAdSet } from "@/lib/ads/business/computeAdsPerAdSet";

const DEFAULT_AGE_MIN = 18;
const DEFAULT_AGE_MAX = 65;

/**
 * @typedef {Object} BuildAdSetInput
 * @property {"prospecting"|"retention"} role
 * @property {string} name
 * @property {number} budget_split_pct — 100 for single ad set, 75/25 for split
 * @property {number} campaign_daily_budget_cents
 * @property {string} optimization_goal
 * @property {string} optimization_event
 * @property {Object} targeting_core — geo_locations + custom_audiences + excluded
 * @property {0|1} advantage_audience
 * @property {number} target_cpa_cents
 * @property {{min?: number, max?: number} | null} age_range — override default
 */

/**
 * @param {BuildAdSetInput} input
 * @returns {Object} AdSet shape per planDataSchema
 */
export function buildAdSet({
  role,
  name,
  budget_split_pct,
  campaign_daily_budget_cents,
  optimization_goal,
  optimization_event,
  targeting_core,
  advantage_audience,
  target_cpa_cents,
  age_range,
  // Flight length + the strategist's DECIDED ad count. When chosen_ad_count is
  // set, computeAdsPerAdSet honors it (clamped only to PHYSICAL delivery — Blot
  // may run more ads than read cleanly for a directional read); when null, it
  // falls back to the legacy deterministic default.
  duration_days = 14,
  chosen_ad_count = null,
}) {
  const dailyAdSetSpendCents = Math.round(campaign_daily_budget_cents * (budget_split_pct / 100));
  const ads_per_ad_set = computeAdsPerAdSet({
    dailyAdSetSpendCents,
    targetCpaCents: target_cpa_cents,
    durationDays: duration_days,
    chosenAdCount: chosen_ad_count,
  });

  return {
    role,
    name,
    budget_split_pct,
    optimization_goal,
    billing_event: "IMPRESSIONS",
    optimization_event,
    targeting: {
      ...targeting_core,
      targeting_automation: { advantage_audience },
      age_range: {
        min: age_range?.min ?? DEFAULT_AGE_MIN,
        max: age_range?.max ?? DEFAULT_AGE_MAX,
      },
    },
    ads_per_ad_set,
  };
}
