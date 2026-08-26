/**
 * Testing methodology playbook — ABO testing structure rules.
 * One creative per ad set, wait for statistical significance before declaring winners.
 *
 * Sources:
 * - Flighted (2025): ABO testing methodology
 * - Metalla (2025): Creative testing budget rules
 * - Motion (2026): Meta Ads testing best practices
 */

export const PLAYBOOK_META = {
  summary: "How to run a fair test between ads. One idea per ad set, enough budget for each to get a real chance, and no declaring a winner before the numbers can actually support it.",
  usedFor: "Feeds the testing strategy used when a plan is built, including how much budget a test needs and how much to trust an early result.",
  lastReviewed: "2026-03-27",
  nextReviewDue: "2026-06-27",
  sources: [
    { name: "Flighted", url: "https://flighted.io/blog/meta-ads-testing", accessed: "2026-03-27" },
    { name: "Metalla", url: "https://metalla.io/blog/creative-testing", accessed: "2026-03-27" },
    { name: "Motion", url: "https://motionapp.com/blog/testing-methodology", accessed: "2026-03-27" },
  ],
  valuesToVerify: ["TESTING_RULES"],
};

export const TESTING_RULES = {
  STRUCTURE: "ABO",           // Ad Budget Optimization for testing
  BUDGET_SPLIT_PCT: 30,       // 30% of total budget for testing campaign
  ONE_CREATIVE_PER_ADSET: true,
  MIN_IMPRESSIONS: 5000,      // Minimum impressions before evaluation
  MIN_CONVERSIONS: 25,        // 25 = SMB-friendly floor. Industry best practice: 50+ per variant (AdRow 2026)
  MIN_DAYS: 3,                // Minimum days to run before judging
  MAX_DAYS: 5,                // Maximum days before forcing a decision
  BUDGET_PER_VARIATION_MULTIPLIER: 2, // Budget per variation >= 2x target CPA
};

// Confidence tiers based on conversion count per variant.
// Industry best practice: 50+ conversions per variant for statistical robustness (AdRow 2026).
// 25 is the SMB-friendly floor — most small-budget campaigns can't wait for 50.
export const CONFIDENCE_TIERS = {
  low:      { min: 0,  max: 24, label: "Low confidence — results may be unreliable" },
  moderate: { min: 25, max: 49, label: "Moderate confidence — directionally reliable" },
  high:     { min: 50, max: Infinity, label: "High confidence — statistically robust" },
};

/** Get confidence tier label for a conversion count. */
export function getConfidenceTier(conversions) {
  if (conversions >= CONFIDENCE_TIERS.high.min) return CONFIDENCE_TIERS.high;
  if (conversions >= CONFIDENCE_TIERS.moderate.min) return CONFIDENCE_TIERS.moderate;
  return CONFIDENCE_TIERS.low;
}

/**
 * Check if a test has enough data to evaluate results.
 * @param {number} impressions
 * @param {number} conversions
 * @param {number} daysRunning
 * @returns {{ ready: boolean, reason?: string }}
 */
export function isTestReady(impressions, conversions, daysRunning) {
  if (daysRunning < TESTING_RULES.MIN_DAYS) {
    return { ready: false, reason: `Need at least ${TESTING_RULES.MIN_DAYS} days (currently ${daysRunning})` };
  }
  if (impressions < TESTING_RULES.MIN_IMPRESSIONS) {
    return { ready: false, reason: `Need ${TESTING_RULES.MIN_IMPRESSIONS}+ impressions (currently ${impressions})` };
  }
  if (conversions < TESTING_RULES.MIN_CONVERSIONS) {
    return { ready: false, reason: `Need ${TESTING_RULES.MIN_CONVERSIONS}+ conversions (currently ${conversions})` };
  }
  return { ready: true };
}

/**
 * Calculate minimum daily budget for a test with N variations.
 * @param {number} targetCPACents - Target CPA in cents
 * @param {number} variationCount - Number of creative variations
 * @returns {number} Daily budget in cents
 */
export function calculateTestBudget(targetCPACents, variationCount = 1) {
  if (!targetCPACents || targetCPACents <= 0) return 0;
  return targetCPACents * TESTING_RULES.BUDGET_PER_VARIATION_MULTIPLIER * variationCount;
}
