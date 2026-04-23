/**
 * buildMultiCampaignStructure — Phase 4B composer.
 *
 * Merges two orthogonal decisions:
 *   1. Strategy: recommendCampaignStructure() → DCO / ABO_CBO / ADVANTAGE_PLUS
 *   2. Audience: buildCampaignStructure() per campaign with constraints
 *
 * ABO test campaign: broad audience only (isolate creative variable).
 * CBO scale campaign: all audience types (broad + lookalike + retargeting).
 * Single-campaign types (DCO, Advantage+): all audiences in one campaign.
 */

import { recommendCampaignStructure, applyFixedCreativeOverride } from "@/playbooks/testingStrategyPlaybook";
import { recommendBudgetType } from "@/playbooks/campaignLifecyclePlaybook";
import { buildCampaignStructure } from "./buildCampaignStructure";
import { getBudgetTier } from "@/lib/ads/business/tiers";
import { inferBusinessModel } from "@/playbooks/businessModelMap";

/**
 * @param {Object} params
 * @param {number} params.budgetCents - Daily budget in cents
 * @param {string} params.objective - Meta objective (e.g. OUTCOME_SALES)
 * @param {Object} params.businessProfile - { isColdStart, AOV, grossMarginPercent, ... }
 * @param {Object|null} params.audienceConfig - Audience splits config
 * @param {Object} params.brandKit - { industry, ... }
 * @param {boolean} params.isFirstCampaign
 * @param {boolean} params.hasEndDate
 * @param {number} [params.fixedCreativeCount] - If user provides fixed ads (not components)
 * @returns {{
 *   campaigns: Array,
 *   budget_type: { type: string, reasoning: string },
 *   structure_decision: { structure: string, reasoning: string, creativeSpec: object },
 *   ad_sets_flat: Array
 * }}
 */
export function buildMultiCampaignStructure({
  budgetCents,
  objective,
  businessProfile = {},
  audienceConfig = null,
  brandKit = {},
  isFirstCampaign = false,
  hasEndDate = false,
  fixedCreativeCount = null,
}) {
  const budgetTier = getBudgetTier(budgetCents);

  // 1. Strategy decision
  let structureDecision = recommendCampaignStructure({
    budgetTier,
    dailyBudgetCents: budgetCents,
    businessModel: inferBusinessModel(brandKit),
    objective,
    hasProductCatalog: false, // ASC deferred — no product catalog integration
  });

  // Override if user provides fixed creatives that don't work with DCO
  if (fixedCreativeCount != null) {
    structureDecision = applyFixedCreativeOverride(fixedCreativeCount, structureDecision);
  }

  // 2. Budget type decision
  const isTesting = structureDecision.structure === "ABO_CBO";
  const budgetType = recommendBudgetType({ isFirstCampaign, isTesting, hasEndDate });

  // 3. Build campaigns array
  const campaigns = buildCampaignsArray(structureDecision, {
    budgetCents, objective, businessProfile, audienceConfig,
  });

  // 4. Flatten ad_sets for backward compat
  const adSetsFlat = campaigns.flatMap((c) => c.ad_sets);

  return {
    campaigns,
    budget_type: budgetType,
    structure_decision: structureDecision,
    ad_sets_flat: adSetsFlat,
  };
}

/**
 * Build campaigns array from strategy decision.
 */
function buildCampaignsArray(decision, { budgetCents, objective, businessProfile, audienceConfig }) {
  if (decision.structure === "ABO_CBO") {
    return buildAboCboCampaigns(decision, { budgetCents, objective, businessProfile, audienceConfig });
  }
  return [buildSingleCampaign(decision, { budgetCents, objective, businessProfile, audienceConfig })];
}

/**
 * Single campaign (DCO, Advantage+, ASC).
 */
function buildSingleCampaign(decision, { budgetCents, objective, businessProfile, audienceConfig }) {
  const structure = buildCampaignStructure({
    budgetCents, objective, businessProfile, audienceConfig,
  });
  return {
    structure_type: decision.structure === "DCO" ? "DCO" : "ADVANTAGE_PLUS",
    purpose: "combined",
    campaign_role: "combined",
    budget_pct: 100,
    budget_cents: budgetCents,
    budget_level: "adset",
    ad_sets: structure.ad_sets,
    creative_format: decision.creativeSpec?.format || "static_ads",
    creative_spec: decision.creativeSpec,
  };
}

/**
 * ABO test + CBO scale (two campaigns).
 */
function buildAboCboCampaigns(decision, { budgetCents, objective, businessProfile, audienceConfig }) {
  const split = decision.budgetSplit || { testing: 15, scaling: 85 };
  const testBudgetCents = Math.round(budgetCents * split.testing / 100);
  const scaleBudgetCents = budgetCents - testBudgetCents;

  // ABO test: broad audience only — force isColdStart to suppress audience splits
  const testStructure = buildCampaignStructure({
    budgetCents: testBudgetCents,
    objective,
    businessProfile: { ...businessProfile, isColdStart: true },
    audienceConfig: audienceConfig ? { geo: audienceConfig.geo } : null,
  });

  // CBO scale: all audience types
  const scaleStructure = buildCampaignStructure({
    budgetCents: scaleBudgetCents,
    objective,
    businessProfile,
    audienceConfig,
  });

  return [
    {
      structure_type: "ABO",
      purpose: "test",
      campaign_role: "test",
      budget_pct: split.testing,
      budget_cents: testBudgetCents,
      budget_level: "adset",
      ad_sets: testStructure.ad_sets,
      creative_format: decision.creativeSpec?.format || "distinct_ads",
      creative_spec: decision.creativeSpec,
    },
    {
      structure_type: "CBO",
      purpose: "scale",
      campaign_role: "scale",
      budget_pct: split.scaling,
      budget_cents: scaleBudgetCents,
      budget_level: "campaign",
      ad_sets: scaleStructure.ad_sets,
      creative_format: decision.creativeSpec?.format || "distinct_ads",
      creative_spec: decision.creativeSpec,
    },
  ];
}
