/**
 * Audience strategy — advisory only. Default is 1 ad set (Meta best practice).
 * When user requests 2+ audiences at low budget, suggest consolidating.
 * Meta: broad targeting gathers conversion signal fastest.
 */

const CONVERSION_OBJECTIVES = ["OUTCOME_LEADS", "OUTCOME_SALES"];
const BROAD_RECOMMENDED_DAILY_CENTS = 4000; // $40/day

export function audienceStrategy(draft, budgetTier = null) {
  const adSets = draft?.ad_sets || [];
  const budgetTotal = draft?.budget_total_cents || 0;
  const objective = draft?.objective || "";

  if (!CONVERSION_OBJECTIVES.includes(objective)) return { pass: true };
  if (adSets.length <= 1) return { pass: true };

  const useBroadRec = budgetTier === "tier_0" || budgetTier === "tier_1" || budgetTotal < BROAD_RECOMMENDED_DAILY_CENTS;
  if (!useBroadRec) return { pass: true };

  const budgetPerSet = Math.floor(budgetTotal / adSets.length);
  return {
    pass: true,
    warning: `At $${(budgetTotal / 100).toFixed(0)}/day with ${adSets.length} audiences, each gets ~$${(budgetPerSet / 100).toFixed(0)}/day. The platform learns fastest with 1 broad audience—consider "Broad audience — Let Meta find your best audience (recommended)".`,
  };
}
