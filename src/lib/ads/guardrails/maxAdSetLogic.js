/**
 * Max ad set logic — advisory only. Meta accepts any count.
 * With limited budget, multiple ad sets dilute learning (~50 events/week needed per ad set).
 */

const RECOMMENDED_MAX_AD_SETS_LOW_BUDGET = 3;
const LOW_BUDGET_THRESHOLD_CENTS = 15000; // $150/day

export function maxAdSetLogic(draft) {
  const adSets = draft?.ad_sets || [];
  const budgetTotal = draft?.budget_total_cents || 0;

  if (budgetTotal < LOW_BUDGET_THRESHOLD_CENTS && adSets.length > RECOMMENDED_MAX_AD_SETS_LOW_BUDGET) {
    return {
      pass: true,
      warning: `With $${(budgetTotal / 100).toFixed(0)}/day across ${adSets.length} audiences, each gets less data for Meta to optimize. For faster learning, consider ${RECOMMENDED_MAX_AD_SETS_LOW_BUDGET} or fewer—you can add more once results stabilize.`,
    };
  }
  return { pass: true };
}
