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
