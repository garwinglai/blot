/**
 * structureToProposedPlan — convert a per-objective builder structure
 * (buildSalesPlan / buildLeadsPlan output: { campaign, ad_sets, economics })
 * into the PlanOutputSchema-shaped `proposed_plan` that the live pipeline
 * already consumes (composePrefilled → proposePlanDocument → llmPlanToPlanData).
 *
 * Why this exists (BLOT-GENERIC-STRATEGIST-PLAN.md §13): the Adaptive Strategist
 * produces a deterministic builder `structure`, but downstream
 * (llmPlanToPlanData.translateAdSet) reads the LLM-articulator field names
 * (audience_role, targeting.geo.countries, custom_audiences[].audience_id).
 * This is a PURE, deterministic reshape — no second LLM call. Creative
 * direction is intentionally deferred to the post-approval creative flow, so
 * creative_brief carries only the deterministic ad_count + a CTA default and
 * kill_rules/refresh stay null (translateAdSet tolerates null).
 *
 * MONEY-CRITICAL: buildSalesPlan targeting uses custom_audiences:[{id,name,role}]
 * but translateAdSet reads `audience_id`. A naive pass-through would silently
 * drop the past-customer EXCLUSION. We map id → audience_id explicitly.
 */

import { getAdSetAudienceRole } from "@/lib/ads/draft/getCampaignsFromPlan";

const DEFAULT_CTA_BY_OBJECTIVE = {
  OUTCOME_SALES: "SHOP_NOW",
  OUTCOME_LEADS: "SIGN_UP",
  OUTCOME_TRAFFIC: "LEARN_MORE",
  OUTCOME_AWARENESS: "LEARN_MORE",
  OUTCOME_ENGAGEMENT: "LEARN_MORE",
};

// Map buildTargeting's audience `role` → TargetingSchema custom-audience `type`.
// Cosmetic for the proposed_plan (translateAdSet only reads audience_id), kept
// for schema faithfulness.
function roleToType(role) {
  if (role === "past_customers") return "customer_list";
  if (typeof role === "string" && role.startsWith("lookalike")) return "lookalike";
  return "retargeting_pixel";
}

function mapCustomAudiences(list) {
  return (list || []).map((a) => ({ audience_id: a.id ?? a.audience_id, type: roleToType(a.role) }));
}

function mapExcludedAudiences(list) {
  return (list || []).map((a) => ({
    audience_id: a.id ?? a.audience_id,
    reason: a.name || a.role || "exclude",
  }));
}

function convertAdSet(adSet, { objective, campaignDailyCents }) {
  const splitPct = adSet.budget_split_pct ?? 100;
  const budgetCents = adSet.budget_cents
    ?? (campaignDailyCents != null ? Math.round(campaignDailyCents * (splitPct / 100)) : null);
  const t = adSet.targeting || {};
  const geo = t.geo_locations || {};
  return {
    name: adSet.name,
    audience_role: getAdSetAudienceRole(adSet),
    targeting: {
      geo: {
        countries: geo.countries?.length ? geo.countries : ["US"],
        regions: geo.regions || [],
      },
      age: t.age_range ? { min: t.age_range.min, max: t.age_range.max } : undefined,
      advantage_audience: t.targeting_automation?.advantage_audience === 1,
      custom_audiences: mapCustomAudiences(t.custom_audiences),
      excluded_custom_audiences: mapExcludedAudiences(t.excluded_custom_audiences),
    },
    optimization_event: adSet.optimization_event,
    // Carry the builder's resolved optimization_goal + promoted_object so the
    // WEBSITE-vs-INSTANT_FORM decision (LEAD_GENERATION + page vs
    // OFFSITE_CONVERSIONS + pixel) survives to plan_data instead of being
    // re-guessed at push. Only present for objectives whose builder sets them.
    ...(adSet.optimization_goal ? { optimization_goal: adSet.optimization_goal } : {}),
    ...(adSet.promoted_object ? { promoted_object: adSet.promoted_object } : {}),
    billing_event: adSet.billing_event || "IMPRESSIONS",
    bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    budget_split_pct: splitPct,
    budget_cents: budgetCents,
    // Creative direction deferred — only the deterministic ad count + CTA default.
    creative_brief: {
      ad_count: adSet.ads_per_ad_set ?? 1,
      primary_cta: DEFAULT_CTA_BY_OBJECTIVE[objective] || "LEARN_MORE",
      messaging_constraints: [],
    },
    kill_rules: null,
    refresh_cadence_days: null,
  };
}

/**
 * @param {Object} structure - routeObjective output ({ campaign, ad_sets, economics })
 * @param {Object} choice    - the StrategyChoice (objective, structure_approach, restraint_reasons, ...)
 * @returns {Object|null} PlanOutputSchema-shaped { campaigns:[...], restraint_reasons } or null
 */
export function structureToProposedPlan(structure, choice = {}) {
  if (!structure?.campaign || !Array.isArray(structure.ad_sets)) return null;

  const campaign = structure.campaign;
  const objective = campaign.objective || choice.objective || "OUTCOME_SALES";
  const isLifetime = campaign.budget_period === "lifetime";
  const campaignBudgetCents = isLifetime
    ? campaign.lifetime_budget_cents
    : campaign.daily_budget_cents;

  // Single combined campaign — the builders produce one campaign with 1-2 ad
  // sets today. Budget control is the strategist's call: CBO (Meta allocates
  // across ad sets) vs ABO (fixed per ad set). Advantage+ Audience stays on
  // (the modern Sales default); ASC is only chosen when a catalog is wired in,
  // which the builderInput doesn't carry on this path yet. Push branches on
  // budget_level, so both are fully supported downstream.
  const isAbo = choice.budget_control === "abo";
  const campaignEntry = {
    purpose: "combined",
    campaign_role: "combined",
    objective,
    delivery_type: isAbo ? "MANUAL_ABO_ADVANTAGE_AUDIENCE" : "MANUAL_CBO_ADVANTAGE_AUDIENCE",
    catalog_id: null,
    budget_level: isAbo ? "adset" : "campaign",
    budget_cents: campaignBudgetCents ?? 0,
    budget_period: campaign.budget_period || "daily",
    budget_pct_of_plan: 100,
    special_ad_categories: [],
    ad_sets: structure.ad_sets.map((a) =>
      convertAdSet(a, { objective, campaignDailyCents: campaignBudgetCents })),
  };

  return {
    campaigns: [campaignEntry],
    // The lead destination the builder resolved (LEADS only) — persisted so the
    // brief, getPlanLeadDestination, and push all read one truth instead of
    // defaulting to INSTANT_FORM.
    ...(structure.conversion_location ? { lead_conversion_location: structure.conversion_location } : {}),
    restraint_reasons: Array.isArray(choice.restraint_reasons)
      ? choice.restraint_reasons.map((r) =>
          typeof r === "string" ? { not_doing: r, reason: r } : r)
      : [],
  };
}
