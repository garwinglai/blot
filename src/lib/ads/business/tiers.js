/**
 * Budget tier definitions for Blot.
 * Meta-aligned: consolidate ad sets for faster learning.
 * @see Meta: "Combine ad sets... When you run too many ad sets at the same time, each one gets fewer opportunities to learn."
 * @see Meta: "Minimise time and budget spent in the learning phase by consolidating similar content into fewer ad sets."
 *
 * Default: 1 ad set per campaign across all tiers. User can request more via user_requested_audiences or user_preferred_audience_count.
 *
 * tier_0: <$30/day — 1 broad ad set
 * tier_1: $30-100/day — 1 ad set, broad
 * tier_2: $100-300/day — 1 ad set, broad or can_segment if user requests
 * tier_3: $300+/day — 1 ad set, CBO viable
 */

/** @typedef {"tier_0" | "tier_1" | "tier_2" | "tier_3"} BudgetTier */

/** Daily budget boundaries in cents (USD). */
export const BUDGET_TIERS = {
  tier_0: { maxCents: 2999, maxAdSets: 1, campaignType: "ABO", targeting: "broad" },
  tier_1: { maxCents: 9999, maxAdSets: 1, campaignType: "ABO", targeting: "broad" },
  tier_2: { maxCents: 29999, maxAdSets: 1, campaignType: "ABO", targeting: "broad_or_interest" },
  tier_3: { maxCents: Infinity, maxAdSets: 1, campaignType: "CBO", targeting: "full" },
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
