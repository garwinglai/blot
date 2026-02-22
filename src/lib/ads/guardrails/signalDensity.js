/**
 * Signal density — advisory only. Tier-aware thresholds.
 * Meta: ~50 optimization events per 7 days per ad set (learning phase).
 */

const ADVISORY_THRESHOLD_CENTS = 2500; // $25/day per ad set
const CONVERSION_OBJECTIVES = ["OUTCOME_LEADS", "OUTCOME_SALES"];
const AUDIENCE_STRATEGY_THRESHOLD_CENTS = 4000; // $40/day — audienceStrategy covers

export function signalDensity(draft, budgetTier = null) {
  const adSets = draft?.ad_sets || [];
  const budgetTotal = draft?.budget_total_cents || 0;
  const objective = draft?.objective || "";

  if (adSets.length === 0) return { pass: true };

  const budgetPerSet = Math.floor(budgetTotal / adSets.length);
  if (budgetPerSet >= ADVISORY_THRESHOLD_CENTS) return { pass: true };

  if (
    CONVERSION_OBJECTIVES.includes(objective) &&
    adSets.length >= 2 &&
    budgetTotal < AUDIENCE_STRATEGY_THRESHOLD_CENTS
  ) {
    return { pass: true };
  }

  return {
    pass: true,
    warning: `Each audience gets ~$${(budgetPerSet / 100).toFixed(0)}/day. Meta recommends consolidating—fewer ad sets exit learning faster.`,
    suggestion: "Consider 1 consolidated ad set; add more once results stabilize.",
  };
}
