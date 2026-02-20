/**
 * Signal density — advisory only. Meta does NOT publish a per-ad-set $ minimum.
 * Learning phase needs ~50 optimization events per 7 days per ad set (Meta docs).
 * When budget per ad set is low, we surface a non-blocking suggestion.
 * Skips for conversion campaigns with 2+ ad sets below $40—audienceStrategy covers that case.
 */

const ADVISORY_THRESHOLD_CENTS = 2500; // $25/day — heuristic; Meta doesn't define this
const CONVERSION_OBJECTIVES = ["OUTCOME_LEADS", "OUTCOME_SALES"];
const AUDIENCE_STRATEGY_THRESHOLD_CENTS = 4000; // $40/day

export function signalDensity(draft) {
  const adSets = draft?.ad_sets || [];
  const budgetTotal = draft?.budget_total_cents || 0;
  const objective = draft?.objective || "";

  if (adSets.length === 0) return { pass: true };

  const budgetPerSet = Math.floor(budgetTotal / adSets.length);
  if (budgetPerSet >= ADVISORY_THRESHOLD_CENTS) return { pass: true };

  // audienceStrategy gives conversion-specific "use 1 broad" guidance; avoid duplicate
  if (
    CONVERSION_OBJECTIVES.includes(objective) &&
    adSets.length >= 2 &&
    budgetTotal < AUDIENCE_STRATEGY_THRESHOLD_CENTS
  ) {
    return { pass: true };
  }

  return {
    pass: true,
    warning: `Each audience gets ~$${(budgetPerSet / 100).toFixed(0)}/day. For best results, Meta needs more budget per audience to learn—consider starting with fewer audiences, then add more once results are strong.`,
    suggestion: "Fewer ad sets can help learning; you can add more once results stabilize.",
  };
}
