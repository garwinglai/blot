/**
 * Budget tier definitions for Blot.
 * Andromeda-aligned (Meta Oct 2025): Advantage+ campaigns, broad targeting, creative diversity as primary lever.
 * @see Meta: "Combine ad sets... When you run too many ad sets at the same time, each one gets fewer opportunities to learn."
 * @see Meta: "Minimise time and budget spent in the learning phase by consolidating similar content into fewer ad sets."
 * @see Meta Andromeda: creative-first matching, broad targeting outperforms interest-based, Advantage+ default.
 *
 * Default: 1 ad set per campaign, Advantage+ campaign type, broad targeting across all tiers.
 * Creative counts are budget-aware — don't run more creatives than the budget can learn from.
 *
 * tier_0: <$30/day — 1 broad ad set, 3-5 creatives, monthly refresh
 * tier_1: $30-100/day — 1 ad set, broad, 6-8 creatives, biweekly refresh
 * tier_2: $100-300/day — 1 ad set, broad, 8-12 creatives, biweekly refresh
 * tier_3: $300+/day — 1 ad set, broad, 10-20 creatives, weekly refresh
 */

/** @typedef {"tier_0" | "tier_1" | "tier_2" | "tier_3"} BudgetTier */

/** Daily budget boundaries in cents (USD). */
export const BUDGET_TIERS = {
  tier_0: { maxCents: 2999, maxAdSets: 1, campaignType: "ADVANTAGE_PLUS", targeting: "broad", creatives: { min: 3, max: 5 }, refreshCadence: "monthly" },
  tier_1: { maxCents: 9999, maxAdSets: 1, campaignType: "ADVANTAGE_PLUS", targeting: "broad", creatives: { min: 6, max: 8 }, refreshCadence: "biweekly" },
  tier_2: { maxCents: 29999, maxAdSets: 1, campaignType: "ADVANTAGE_PLUS", targeting: "broad", creatives: { min: 8, max: 12 }, refreshCadence: "biweekly" },
  tier_3: { maxCents: Infinity, maxAdSets: 1, campaignType: "ADVANTAGE_PLUS", targeting: "broad", creatives: { min: 10, max: 20 }, refreshCadence: "weekly" },
};

/** @type {BudgetTier[]} */
const TIER_ORDER = ["tier_0", "tier_1", "tier_2", "tier_3"];

/**
 * Get budget tier from daily budget in cents.
 * @param {number} dailyCents - Daily budget in cents
 * @returns {BudgetTier}
 */
export function getBudgetTier(dailyCents) {
  if (!dailyCents || dailyCents < 0) return "tier_0";
  for (const tier of TIER_ORDER) {
    if (dailyCents <= BUDGET_TIERS[tier].maxCents) return /** @type {BudgetTier} */ (tier);
  }
  return "tier_3";
}
