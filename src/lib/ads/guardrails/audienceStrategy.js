/**
 * Audience strategy — advisory only.
 * Meta's Advantage+ and learning phase: broad targeting gathers conversion signal fastest.
 * For low-budget conversion campaigns, 1 broad ad set outperforms multiple interest segments.
 */

const CONVERSION_OBJECTIVES = ["OUTCOME_LEADS", "OUTCOME_SALES"];
const BROAD_RECOMMENDED_DAILY_CENTS = 4000; // $40/day — below this, broad is strongly recommended

export function audienceStrategy(draft) {
  const adSets = draft?.ad_sets || [];
  const budgetTotal = draft?.budget_total_cents || 0;
  const objective = draft?.objective || "";

  if (!CONVERSION_OBJECTIVES.includes(objective)) return { pass: true };
  if (adSets.length <= 1) return { pass: true };
  if (budgetTotal >= BROAD_RECOMMENDED_DAILY_CENTS) return { pass: true };

  const budgetPerSet = Math.floor(budgetTotal / adSets.length);
  return {
    pass: true,
    warning: `At $${(budgetTotal / 100).toFixed(0)}/day with ${adSets.length} audiences, each gets ~$${(budgetPerSet / 100).toFixed(0)}/day. The platform learns fastest with 1 broad audience—it finds converters better than segmented interests at this budget. Consider "Broad — Let the platform find your best customers" as a single audience.`,
  };
}
