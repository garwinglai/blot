/**
 * Testing strategy playbook — campaign structure decision tree.
 * Decides DCO vs ABO+CBO vs ASC based on budget, business type, and objective.
 * Structure drives creative generation — decided BEFORE creatives exist.
 *
 * Sources:
 * - Meta Q4 2024 Advertiser Report: ASC performance data
 * - Meta Business Help Center: DCO, Advantage+ recommendations for small advertisers
 * - Jon Loomer: DCO vs manual testing at various budget levels
 * - Foxwell Digital: DCO performance benchmarks
 * - Flighted, Motion: ABO testing methodology for larger budgets
 */

import { TESTING_RULES, CONFIDENCE_TIERS } from "./testingMethodologyPlaybook";

export const PLAYBOOK_META = {
  lastReviewed: "2026-04-17",
  nextReviewDue: "2026-07-17",
  sources: [
    { name: "Meta — Advantage+ Shopping", url: "https://www.facebook.com/business/help/advantage-plus-shopping", accessed: "2026-04-17" },
    { name: "Meta — Dynamic Creative", url: "https://www.facebook.com/business/help/170372403538781", accessed: "2026-04-17" },
    { name: "Jon Loomer — DCO vs Manual", url: "https://www.jonloomer.com/dynamic-creative-optimization/", accessed: "2026-04-17" },
    { name: "Foxwell Digital — DCO benchmarks", url: "https://www.foxwelldigital.com/blog/dynamic-creative-testing", accessed: "2026-04-17" },
    { name: "Flighted — ABO testing", url: "https://flighted.io/blog/meta-ads-testing", accessed: "2026-03-27" },
  ],
  valuesToVerify: ["STRUCTURE_THRESHOLDS", "CREATIVE_SPECS"],
};

const DAILY_BUDGET_ABO_THRESHOLD_CENTS = 10000; // $100/day — below this, ABO split-testing isn't viable
const DAILY_BUDGET_ASC_THRESHOLD_CENTS = 5000;  // $50/day — minimum for ASC to be effective

/**
 * Default creative specs per structure type.
 * These tell the creative pipeline what to generate.
 */
const CREATIVE_SPECS = {
  ASC: { format: "catalog_variations", note: "Product-specific variations from catalog" },
  DCO: { images: 5, headlines: 5, descriptions: 5, ctas: 3, format: "components" },
  ABO_CBO_MEDIUM: { adsPerAdSet: 1, adSets: 4, format: "distinct_ads" },
  ABO_CBO_LARGE: { adsPerAdSet: 1, adSets: 6, format: "distinct_ads" },
  ADVANTAGE_PLUS_STATIC: { ads: 3, format: "static_ads" },
};

/**
 * Recommend campaign structure based on budget, business model, and objective.
 * Evaluated in priority order — first match wins.
 *
 * @param {{ budgetTier: string, dailyBudgetCents?: number, businessModel?: string, objective?: string, hasProductCatalog?: boolean }} params
 * @returns {{ structure: string, reasoning: string, creativeSpec: object, budgetSplit?: { testing: number, scaling: number } }}
 */
export function recommendCampaignStructure({
  budgetTier,
  dailyBudgetCents = 0,
  businessModel = "product",
  objective = "OUTCOME_SALES",
  hasProductCatalog = false,
}) {
  // 1. ASC for physical-product businesses with product catalog and adequate budget
  const isProductBusiness = businessModel === "product" || businessModel === "mixed";
  if (isProductBusiness && hasProductCatalog && dailyBudgetCents >= DAILY_BUDGET_ASC_THRESHOLD_CENTS) {
    return {
      structure: "ASC",
      reasoning: "Advantage+ Shopping Campaign — Meta's ML handles targeting, bidding, and creative for catalog ads. Research shows ASC drives ~12% lower CPA vs manual campaigns for ecommerce.",
      creativeSpec: CREATIVE_SPECS.ASC,
    };
  }

  // 2. DCO for budgets under $100/day
  if (dailyBudgetCents < DAILY_BUDGET_ABO_THRESHOLD_CENTS) {
    return {
      structure: "DCO",
      reasoning: "Dynamic Creative Optimization — your budget is best spent letting Meta test creative combinations automatically. One ad set tests up to 375 combinations (5 images x 5 headlines x 5 descriptions x 3 CTAs) without splitting budget across ad sets.",
      creativeSpec: CREATIVE_SPECS.DCO,
    };
  }

  // 3. ABO + CBO for $100-300/day
  if (budgetTier === "tier_2" || (dailyBudgetCents >= DAILY_BUDGET_ABO_THRESHOLD_CENTS && dailyBudgetCents < 30000)) {
    return {
      structure: "ABO_CBO",
      reasoning: "ABO testing (15% budget) + CBO scaling (85% budget). Your budget supports proper split testing — each angle gets its own ad set with equal budget for fair comparison. Winners graduate to the scaling campaign.",
      creativeSpec: CREATIVE_SPECS.ABO_CBO_MEDIUM,
      budgetSplit: { testing: 15, scaling: 85 },
    };
  }

  // 4. ABO + CBO with more parallel tests for $300+/day
  return {
    structure: "ABO_CBO",
    reasoning: "ABO testing (15% budget) + CBO scaling (85% budget) with expanded test matrix. Your budget supports parallel tests — audience testing AND creative testing simultaneously.",
    creativeSpec: CREATIVE_SPECS.ABO_CBO_LARGE,
    budgetSplit: { testing: 15, scaling: 85 },
  };
}

/**
 * Get structure recommendation when user provides fixed creatives (not components).
 * If they have <3 fixed ads, DCO doesn't apply — fall back to Advantage+ static.
 *
 * @param {number} fixedCreativeCount
 * @param {object} baseRecommendation - Result of recommendCampaignStructure
 * @returns {object} Potentially overridden recommendation
 */
export function applyFixedCreativeOverride(fixedCreativeCount, baseRecommendation) {
  if (baseRecommendation.structure === "DCO" && fixedCreativeCount < 3) {
    return {
      structure: "ADVANTAGE_PLUS",
      reasoning: `You're providing ${fixedCreativeCount} fixed ad(s). DCO requires component arrays to test combinations. Using Advantage+ with your ads directly. Consider adding more creative variations for better optimization.`,
      creativeSpec: { ...CREATIVE_SPECS.ADVANTAGE_PLUS_STATIC, ads: fixedCreativeCount },
    };
  }
  return baseRecommendation;
}

/**
 * Winner graduation criteria for ABO testing.
 * @returns {{ significance: number, outperformancePct: number, minImpressions: number, minDays: number, confidenceTiers: object }}
 */
export function getWinnerGraduationCriteria() {
  return {
    significance: 0.05,             // p < 0.05
    outperformancePct: 15,          // Must outperform by >15%
    minImpressions: 500,            // Per variant
    minDays: 5,                     // Minimum run time
    confidenceTiers: CONFIDENCE_TIERS,
  };
}

/**
 * Continuous testing rules — never stop testing.
 * @returns {{ reserveBudgetPct: number, refreshTriggers: string[], note: string }}
 */
export function getContinuousTestingRules() {
  return {
    reserveBudgetPct: TESTING_RULES.BUDGET_SPLIT_PCT, // 30% default from testing methodology
    refreshTriggers: [
      "Winner creative CTR declines >20% from peak",
      "Frequency exceeds fatigue threshold on winning ad set",
      "No new creative tested in 14+ days",
    ],
    note: "Even when scaling works, reserve budget for testing new creative. Prevents the 'everything worked for 3 months then died' pattern.",
  };
}
