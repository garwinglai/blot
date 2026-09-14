/**
 * Normalize plan_data to always return a campaigns array.
 * Old plans have ad_sets but no campaigns field.
 * v5 plans live under audience.ad_sets — fall back to that when neither
 * campaigns nor flat ad_sets are present.
 *
 * @param {Object} planData
 * @returns {Array<{ purpose: string, campaign_role: string, structure_type: string, budget_pct: number, ad_sets: Array }>}
 */
export function getCampaignsFromPlan(planData) {
  if (!planData) return [];
  if (planData.campaigns?.length) return planData.campaigns;
  const flatAdSets = planData.ad_sets?.length
    ? planData.ad_sets
    : (planData.audience?.ad_sets || []);
  return [{
    purpose: "combined",
    campaign_role: "combined",
    structure_type: planData.structure_decision?.structure || "ADVANTAGE_PLUS",
    budget_pct: 100,
    budget_cents: planData.daily_budget_cents || planData.budget_cents || 0,
    budget_level: "adset",
    ad_sets: flatAdSets,
    creative_format: "static_ads",
    creative_spec: null,
  }];
}

/**
 * Canonical "all ad sets across the plan" reader — flattens every campaign's
 * ad_sets via getCampaignsFromPlan. Use this instead of reading the flat
 * `plan_data.ad_sets` field directly: ad_sets can live under campaigns[].ad_sets,
 * the flat field, or v5's audience.ad_sets depending on how the plan was built,
 * and this always returns an array regardless of shape.
 *
 * @param {Object} planData
 * @returns {Array} every ad set in the plan
 */
export function getAdSetsFromPlan(planData) {
  return getCampaignsFromPlan(planData).flatMap((c) => c?.ad_sets || []);
}

/**
 * Canonical audience-role reader for a single ad set.
 *
 * Three producers name the audience field differently with overlapping
 * vocabularies:
 *   - canonical AdSetSchema (campaigns[]):     `audience_role`  cold|lookalike|retention|retargeting
 *   - buildCampaignStructure legacy adapter:   `audience_type`  cold|retention   (same vocab subset)
 *   - buildSalesPlan / buildAdSet:             `role`           prospecting|retention
 *
 * Read audience through this so callers never branch on which producer wrote
 * the ad set. `audience_role` wins (canonical), then `audience_type` (same
 * vocab), then `role` mapped to the canonical vocab (prospecting → cold).
 *
 * @param {Object} adSet
 * @returns {"cold"|"lookalike"|"retention"|"retargeting"}
 */
export function getAdSetAudienceRole(adSet) {
  if (!adSet) return "cold";
  if (adSet.audience_role) return adSet.audience_role;
  if (adSet.audience_type) return adSet.audience_type;
  if (adSet.role === "retention") return "retention";
  return "cold"; // role "prospecting" (or unknown) → cold
}
