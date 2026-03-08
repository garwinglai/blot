/**
 * Product budget playbook — deterministic, research-backed.
 * Each product → separate creative; too many creatives = each gets less delivery = slower learning.
 * Research: 1–2 hero products + creative variations outperforms many different products.
 *
 * Research sources:
 * - Meta Business Help: "When you run too many ads at once, each ad delivers less often.
 *   Fewer ads exit the learning phase." (About managing ad volume)
 * - Meta: "Avoid high ad volumes. When you create many ads and ad sets, the delivery system
 *   learns less about each ad." (About the learning phase)
 * - Meta: Ad sets need ~50 optimization events per week to exit learning; low budget +
 *   many ads = "learning limited" (About learning limited)
 * - Meta / Jon Loomer: 6 or fewer creatives per ad set for predictable optimization
 * - Industry: Focus 1–2 hero products; test creative variations (angles, hooks, layouts)
 *
 * @see https://www.facebook.com/business/help/112167992830700 (Learning phase)
 * @see https://www.facebook.com/business/help/2720085414702598 (Ad volume)
 * @see https://www.facebook.com/business/help/269269737396981 (Learning limited)
 * @see tiers.js: tier_0–tier_3 budget boundaries
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "Meta (Learning Phase)", url: "https://www.facebook.com/business/help/112167992830700", accessed: "2026-01-15" },
    { name: "Meta (Ad Volume)", url: "https://www.facebook.com/business/help/2720085414702598", accessed: "2026-01-15" },
    { name: "Meta (Learning Limited)", url: "https://www.facebook.com/business/help/269269737396981", accessed: "2026-01-15" },
  ],
  valuesToVerify: ["MAX_PRODUCTS_BY_TIER"],
};

import { getBudgetTier } from "@/lib/ads/business/tiers";

/**
 * Max hero products by tier. Research: 1–2 hero products + creative variations
 * (angles, hooks, layouts) outperforms many different products. Lower budget =
 * fewer products so each creative gets enough delivery to exit learning.
 */
const MAX_PRODUCTS_BY_TIER = {
  tier_0: 2, // <$30/day — 1–2 hero products; use budget for variations, not more SKUs
  tier_1: 3, // $30–100/day — moderate consolidation
  tier_2: 4, // $100–300/day — sufficient budget for 4 creatives to learn
  tier_3: 6, // $300+/day — Meta's 6 creatives; prefer variations of fewer products
};

/**
 * Max recommended product count for a budget.
 * @param {number} budgetCents - Daily budget in cents
 * @param {string} [tier] - Optional tier; inferred from budget if omitted
 * @returns {number}
 */
export function maxProductsForBudget(budgetCents, tier) {
  const t = tier || getBudgetTier(budgetCents);
  return MAX_PRODUCTS_BY_TIER[t] ?? MAX_PRODUCTS_BY_TIER.tier_0;
}

/**
 * Product count vs budget suggestion. User has final say—we surface recommendations only.
 * @param {Object} params
 * @param {number} params.productCount - Number of products user added
 * @param {number} params.budgetCents - Daily budget in cents
 * @param {string} [params.tier] - Optional tier
 * @returns {{ recommended: number, canProceed: boolean, message: string | null }}
 */
export function getProductCountSuggestion({ productCount, budgetCents, tier }) {
  const recommended = maxProductsForBudget(budgetCents, tier);
  const canProceed = true; // User has final say; we recommend, never block
  if (productCount <= recommended) {
    return { recommended, canProceed, message: null };
  }
  const budgetDollars = (budgetCents / 100).toFixed(0);
  const message =
    `At $${budgetDollars}/day we recommend focusing on 1–${recommended} hero products and testing creative variations (angles, hooks, layouts) rather than many different products. ` +
    "Under Meta's Andromeda system, creative diversity (different angles, formats, visual styles) matters more than product count. Focus your budget on diverse creative variations of your hero products. " +
    "Meta's system learns better when each creative gets enough delivery—fewer products with more variations per product helps exit the learning phase faster. " +
    "To advertise more products, you can increase your daily budget. You can still proceed with more images if you prefer.";
  return { recommended, canProceed, message };
}
