/**
 * Max ad set logic — advisory only. Tier-aware max from BUDGET_TIERS.
 * Meta: consolidate ad sets for faster learning (~50 events/ad set).
 */

import { BUDGET_TIERS } from "@/lib/ads/business/tiers";

export function maxAdSetLogic(draft, budgetTier = null) {
  const adSets = draft?.ad_sets || [];
  const budgetTotal = draft?.budget_total_cents || 0;

  const maxForTier =
    budgetTier && BUDGET_TIERS[budgetTier]
      ? BUDGET_TIERS[budgetTier].maxAdSets
      : 1;

  if (adSets.length > maxForTier) {
    return {
      pass: true,
      warning: `With $${(budgetTotal / 100).toFixed(0)}/day, Meta recommends consolidating to 1 ad set for faster learning. You have ${adSets.length}—fewer ad sets let the delivery system learn faster.`,
    };
  }
  return { pass: true };
}
