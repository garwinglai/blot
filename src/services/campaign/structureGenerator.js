/**
 * Campaign structure generator — produces a 2-campaign proposal.
 * Testing (ABO, 30%) for clean creative comparison.
 * Scaling (Advantage+, 70%) for winners with Meta's auto-optimization.
 * Pure function. No DB, no Meta API. Returns a draft for HITL approval.
 */

import { STRUCTURE_RULES, idealBudgetSplit } from "@/playbooks/campaignStructurePlaybook";
import { calculateTestBudget } from "@/playbooks/testingMethodologyPlaybook";

/**
 * Generate a 2-campaign structure from budget + creatives.
 * @param {{ totalDailyCents: number, profileData: { breakEvenCPA?: number }, existingCreatives?: Array }} params
 * @returns {{ testingCampaign: object, scalingCampaign: object, reasoning: string }}
 */
export function generateCampaignStructure({ totalDailyCents, profileData = {}, existingCreatives = [] }) {
  if (!totalDailyCents || totalDailyCents <= 0) {
    return { testingCampaign: null, scalingCampaign: null, reasoning: "Budget required to generate structure" };
  }

  const { testingCents, scalingCents } = idealBudgetSplit(totalDailyCents);
  const creativeCount = existingCreatives.length || 1;

  // Calculate minimum budget needed for meaningful testing
  const minTestBudget = profileData.breakEvenCPA
    ? calculateTestBudget(profileData.breakEvenCPA, creativeCount)
    : 0;

  const testingCampaign = {
    name: "Testing — Creative Comparison",
    type: STRUCTURE_RULES.TESTING_TYPE,
    dailyBudgetCents: testingCents,
    targeting: STRUCTURE_RULES.TARGETING,
    adSets: existingCreatives.map((creative, i) => ({
      name: `Test ${i + 1} — ${creative.angle || "Variation"}`,
      dailyBudgetCents: Math.round(testingCents / creativeCount),
      creativeId: creative.id,
    })),
  };

  const scalingCampaign = {
    name: "Scaling — Winners Only",
    type: STRUCTURE_RULES.SCALING_TYPE,
    dailyBudgetCents: scalingCents,
    targeting: STRUCTURE_RULES.TARGETING,
    adSets: [], // Populated when winners are promoted from testing
  };

  const budgetWarning = minTestBudget > testingCents
    ? ` Note: ideal testing budget is $${(minTestBudget / 100).toFixed(0)}/day for ${creativeCount} variations, but only $${(testingCents / 100).toFixed(0)} allocated.`
    : "";

  return {
    testingCampaign,
    scalingCampaign,
    reasoning: `${STRUCTURE_RULES.TESTING_BUDGET_PCT}/${STRUCTURE_RULES.SCALING_BUDGET_PCT} split: $${(testingCents / 100).toFixed(0)}/day testing (${STRUCTURE_RULES.TESTING_TYPE}), $${(scalingCents / 100).toFixed(0)}/day scaling (${STRUCTURE_RULES.SCALING_TYPE}).${budgetWarning}`,
  };
}
