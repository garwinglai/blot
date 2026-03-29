/**
 * Validates an existing Meta campaign structure against the 2-campaign ideal.
 * Pure function — checks structure, doesn't modify anything.
 */

import { STRUCTURE_RULES } from "@/playbooks/campaignStructurePlaybook";

const BUDGET_TOLERANCE_PCT = 10; // Allow 10% deviation from ideal split

/**
 * Validate campaigns against the recommended 2-campaign structure.
 * @param {Array} campaigns - Meta campaigns with { id, name, buying_type, objective, daily_budget }
 * @param {Array} adSets - Ad sets with { id, campaign_id, daily_budget, ads: [] }
 * @returns {{ isValid: boolean, deviations: Array<{ type: string, message: string }> }}
 */
export function validateCampaignStructure(campaigns, adSets) {
  const deviations = [];

  // Check campaign count and types
  const aboCampaigns = campaigns.filter((c) => c.buying_type === "AUCTION" && !c.is_advantage_plus);
  const ascCampaigns = campaigns.filter((c) => c.is_advantage_plus);

  if (aboCampaigns.length === 0) {
    deviations.push({ type: "missing_testing", message: "No ABO testing campaign found" });
  }
  if (ascCampaigns.length === 0) {
    deviations.push({ type: "missing_scaling", message: "No Advantage+ scaling campaign found" });
  }
  if (aboCampaigns.length > 1) {
    deviations.push({ type: "extra_testing", message: `${aboCampaigns.length} ABO campaigns found (expected 1)` });
  }

  // Check budget split
  if (aboCampaigns.length === 1 && ascCampaigns.length >= 1) {
    const totalBudget = campaigns.reduce((sum, c) => sum + (c.daily_budget || 0), 0);
    if (totalBudget > 0) {
      const testingPct = (aboCampaigns[0].daily_budget / totalBudget) * 100;
      const deviation = Math.abs(testingPct - STRUCTURE_RULES.TESTING_BUDGET_PCT);
      if (deviation > BUDGET_TOLERANCE_PCT) {
        deviations.push({
          type: "budget_split",
          message: `Testing budget is ${testingPct.toFixed(0)}% (expected ~${STRUCTURE_RULES.TESTING_BUDGET_PCT}%)`,
        });
      }
    }
  }

  // Check one creative per ad set in testing campaign
  if (aboCampaigns.length === 1) {
    const testAdSets = adSets.filter((as) => as.campaign_id === aboCampaigns[0].id);
    const multiCreative = testAdSets.filter((as) => (as.ads?.length || 0) > 1);
    if (multiCreative.length > 0) {
      deviations.push({
        type: "multi_creative_test",
        message: `${multiCreative.length} test ad sets have multiple creatives (should be 1 each)`,
      });
    }
  }

  return { isValid: deviations.length === 0, deviations };
}
