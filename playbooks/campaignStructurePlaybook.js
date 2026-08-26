/**
 * Campaign structure playbook — 2-campaign testing/scaling system.
 * Testing campaign (ABO, 30% budget) + Scaling campaign (Advantage+, 70% budget).
 *
 * Sources:
 * - Flighted (2025): 2-campaign structure methodology
 * - Meta official: Advantage+ Shopping Campaigns best practices
 * - Marpipe (2025): Testing vs scaling budget allocation
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-03-27",
  nextReviewDue: "2026-06-27",
  sources: [
    { name: "Flighted", url: "https://flighted.io/blog/campaign-structure", accessed: "2026-03-27" },
    { name: "Meta Business Help", url: "https://www.facebook.com/business/help/advantage-plus", accessed: "2026-03-27" },
    { name: "Marpipe", url: "https://marpipe.com/blog/testing-vs-scaling", accessed: "2026-03-27" },
  ],
  valuesToVerify: ["STRUCTURE_RULES"],
};

export const STRUCTURE_RULES = {
  TESTING_BUDGET_PCT: 30,      // 30% of total budget for testing
  SCALING_BUDGET_PCT: 70,      // 70% of total budget for scaling
  TESTING_TYPE: "ABO",         // Ad Budget Optimization for clean comparisons
  SCALING_TYPE: "ADVANTAGE_PLUS", // Advantage+ for scaling winners
  TARGETING: "broad",          // Broad targeting, let Meta optimize
  WINNER_PRESERVE_POST_ID: true, // Preserve Post ID when promoting winners
};

/**
 * Calculate ideal budget split between testing and scaling campaigns.
 * @param {number} totalDailyCents - Total daily budget in cents
 * @returns {{ testingCents: number, scalingCents: number }}
 */
export function idealBudgetSplit(totalDailyCents) {
  if (!totalDailyCents || totalDailyCents <= 0) return { testingCents: 0, scalingCents: 0 };
  const testingCents = Math.round(totalDailyCents * STRUCTURE_RULES.TESTING_BUDGET_PCT / 100);
  const scalingCents = totalDailyCents - testingCents; // Remainder to avoid rounding drift
  return { testingCents, scalingCents };
}
