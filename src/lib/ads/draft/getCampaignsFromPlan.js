/**
 * Normalize plan_data to always return a campaigns array.
 * Old plans (pre-4B) have ad_sets but no campaigns field.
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
 * `plan_data.ad_sets` duplicate directly (v4/v5 collapse, BLOT-GENERIC-STRATEGIST-PLAN.md §14):
 * it returns campaigns[].ad_sets when present (canonical), falls back to the flat
 * shape and then v5 audience.ad_sets, and always returns an array. Behavior-preserving
 * for flat-shaped plans (returns the same ad_sets); shape-agnostic for the rest.
 *
 * @param {Object} planData
 * @returns {Array} every ad set in the plan
 */
export function getAdSetsFromPlan(planData) {
  return getCampaignsFromPlan(planData).flatMap((c) => c?.ad_sets || []);
}

/**
 * Canonical audience-role reader for a single ad set (v4/v5 collapse §14).
 *
 * Three producers historically named the audience field differently with
 * overlapping vocabularies:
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
