/**
 * Deterministic campaign structure — Phase 2.
 * Builds ad_sets from budget, objective, and businessProfile.
 * Meta-aligned: consolidate ad sets for faster learning.
 *
 * @see Meta: "Combine ad sets... When you run too many ad sets at the same time, each one gets fewer opportunities to learn."
 * @see Meta: ~50 optimization events in 7 days to exit learning phase
 * @see Meta: Min budget = Target CPA × 50 ÷ 7 (third-party interpretation)
 */

import { BUDGET_TIERS, getBudgetTier } from "@/lib/ads/business/tiers";
import {
  calculateBreakEvenCPA,
  calculateMinBudgetForLearning,
} from "@/lib/ads/business/mathHelpers";

const BROAD_AD_SET_NAME_SINGLE = "Broad audience — Let Meta find your best audience (recommended)";
const BROAD_AD_SET_NAME_PREFIX = "Broad audience";

/** AOV thresholds in cents. Low < $50 = 5000, High > $200 = 20000 */
const AOV_LOW_CENTS = 5000;
const AOV_HIGH_CENTS = 20000;

/**
 * Build deterministic campaign structure.
 * @param {Object} params
 * @param {number} params.budgetCents - Daily budget in cents
 * @param {string} params.objective - Meta objective (OUTCOME_LEADS, OUTCOME_SALES, etc.)
 * @param {Object} [params.businessProfile] - From buildBusinessProfile
 * @returns {{ ad_sets: Array<{ name: string, budget_cents: number, targeting?: object, optimization_event: string }>, campaignType: string, reasoning: string }}
 */
export function buildCampaignStructure({ budgetCents, objective, businessProfile = {} }) {
  const tier = getBudgetTier(budgetCents);
  const tierDef = BUDGET_TIERS[tier] || BUDGET_TIERS.tier_0;
  const isColdStart = businessProfile.isColdStart === true;
  const aovCents = businessProfile.AOV != null ? Number(businessProfile.AOV) : null;
  const margin = businessProfile.grossMarginPercent != null ? Number(businessProfile.grossMarginPercent) : null;

  // Cold start: 1 broad ad set regardless of tier (Meta: build signal first)
  let maxAdSets = tierDef.maxAdSets;
  if (isColdStart) {
    maxAdSets = 1;
  } else if (aovCents != null && aovCents > 0) {
    // Low AOV (<$50): prefer 1 broad; more ad sets dilute learning
    if (aovCents < AOV_LOW_CENTS) {
      maxAdSets = Math.min(maxAdSets, 1);
    }
    // High AOV (>$200): allow tier max
  }

  const campaignType = tierDef.campaignType;
  const targetCPA = getTargetCPA(aovCents, margin);
  const minBudgetPerAdSet = targetCPA > 0
    ? calculateMinBudgetForLearning(targetCPA, 50)
    : 0;

  // Split budget across ad sets; ensure each gets at least minBudgetPerAdSet when we have target CPA
  const numAdSets = Math.max(1, maxAdSets);
  let budgetPerAdSet = Math.floor(budgetCents / numAdSets);

  if (minBudgetPerAdSet > 0 && budgetPerAdSet < minBudgetPerAdSet && numAdSets > 1) {
    // Can't support this many ad sets at min budget — reduce to 1
    const adSets = buildAdSets(1, budgetCents, objective);
    const reasoning = buildReasoning(tier, budgetCents, businessProfile, 1, true);
    return { ad_sets: adSets, campaignType, reasoning };
  }

  const adSets = buildAdSets(numAdSets, budgetCents, objective);
  const reasoning = buildReasoning(tier, budgetCents, businessProfile, numAdSets, false);
  return { ad_sets: adSets, campaignType, reasoning };
}

function getTargetCPA(aovCents, marginPercent) {
  if (aovCents == null || aovCents <= 0 || marginPercent == null || marginPercent <= 0) return 0;
  return calculateBreakEvenCPA(aovCents, marginPercent);
}

function buildAdSets(count, totalBudgetCents, objective) {
  const budgetPer = Math.floor(totalBudgetCents / count);
  const optimizationEvent = objective === "OUTCOME_SALES" ? "OUTCOME_SALES" : objective || "OUTCOME_LEADS";
  const adSets = [];
  for (let i = 0; i < count; i++) {
    const name =
      count === 1
        ? BROAD_AD_SET_NAME_SINGLE
        : `${BROAD_AD_SET_NAME_PREFIX} ${i + 1} — Let Meta find your best audience (recommended)`;
    adSets.push({
      name,
      budget_cents: budgetPer,
      targeting: {},
      optimization_event: optimizationEvent,
    });
  }
  return adSets;
}

function buildReasoning(tier, budgetCents, profile, numAdSets, reducedForLearning) {
  const budget = `$${(budgetCents / 100).toFixed(0)}/day`;
  if (profile?.isColdStart) {
    return `New to ads—one broad audience lets Meta build signal first. Scale after you have results.`;
  }
  if (reducedForLearning) {
    return `At ${budget}, one broad audience ensures enough budget per ad set for Meta to exit learning (~50 events/week).`;
  }
  if (numAdSets === 1) {
    return `At ${budget}, one broad audience lets Meta find your best customers. Simple setup, faster learning.`;
  }
  return `At ${budget}, ${numAdSets} audience(s). Consolidating helps Meta exit learning faster.`;
}
