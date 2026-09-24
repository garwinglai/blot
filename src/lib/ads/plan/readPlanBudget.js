/**
 * The truth about this budget: what it buys, and what that means for how it will deliver.
 *
 * ⚠️ THE BAR IS PER AD SET, WHICH IS HOW META ACTUALLY APPLIES IT. Learning is an AD SET state:
 * each one needs about 50 optimization events in a week to leave it. Grading the CAMPAIGN's
 * weekly results against 50 quietly passes a plan that splits those results across two ad sets,
 * where neither is close. 3.7 leads a week across two ad sets is 1.9 each, not 3.7.
 *
 * ⚠️ THREE BANDS, AND THE MIDDLE ONE IS BOTH THE COMMON CASE AND THE HONEST ONE. Most plans in
 * this product will not clear learning — a $94 lead needs roughly $670 a day per ad set — so the
 * useful thing to say is not a grade but a consequence: costs run higher and swing more, the run
 * still answers what a result costs, and the pixel it trains makes the next campaign cheaper.
 * Owner's instruction, 2026-09-23: say the truth for a low budget, a medium one and a big one,
 * rather than stamping "Enough to learn from" on everything and meaning nothing by it.
 *
 * ⚠️ DETERMINISTIC, NOT WRITTEN BY THE MODEL. Which band a budget falls in is arithmetic against
 * a published platform constant, so it is computed here and cannot drift between plans. What the
 * campaign is TRYING to do is Blot's judgment and stays in Blot's own prose.
 *
 * Pure, and its whole import chain is pure: a client component reads this.
 */

import { RESULTS_TO_PRICE_ONE, META_LEARNING_EVENTS_PER_WEEK } from "@/lib/ads/business/resultFloors";
import { recommendedLearningDailyCents } from "@/lib/ads/business/mathHelpers";
import { getAdSetsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";
import { planDailyCents } from "@/lib/utils/budget";
import { readPlanGoal } from "./readPlanGoal";

const pos = (n) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null);
const round1 = (n) => Math.round(n * 10) / 10;

const BAND = {
  clears: { label: "Clears learning", tone: "sage" },
  limited: { label: "Learning limited", tone: "amber" },
  thin: { label: "Too thin to read", tone: "amber" },
};

/**
 * @param {Object} planData
 * @returns {Object|null} null when there is no goal cost or budget to reason from
 */
export function readPlanBudget(planData) {
  const goal = readPlanGoal(planData);
  const dailyCents = pos(planDailyCents(planData));
  const days = pos(planData?.schedule?.duration_days) ?? pos(planData?.commitment?.duration_days);
  if (!goal || !dailyCents || !days) return null;

  const costCents = pos(goal.goalCostCents) ?? pos(goal.costRange?.midCents);
  if (!costCents) return null;

  const totalCents = dailyCents * days;
  const expected = pos(goal.expectedResults) ?? Math.round(totalCents / costCents);
  /**
   * ⚠️ FROM THE RATE, NOT FROM THE ROUNDED TOTAL. Dividing the rounded 15 back out gave 3.5 a
   * week while Blot's own sentence on the same plan said 3.7 — one number, two answers, both on
   * screen. The pace is what the budget buys per day, so it comes from the budget.
   */
  const perWeek = round1((dailyCents / costCents) * 7);

  // At least one: a plan whose ad sets are not drafted yet still runs as one.
  const adSets = Math.max(1, getAdSetsFromPlan(planData).length);
  const perAdSetPerWeek = round1(perWeek / adSets);
  const clearingDailyCents = (recommendedLearningDailyCents(costCents) || 0) * adSets || null;

  const band = perAdSetPerWeek >= META_LEARNING_EVENTS_PER_WEEK
    ? "clears"
    : expected >= RESULTS_TO_PRICE_ONE ? "limited" : "thin";

  return {
    band,
    ...BAND[band],
    dailyCents,
    days,
    totalCents,
    costCents,
    expected,
    perWeek,
    adSets,
    perAdSetPerWeek,
    barPerWeek: META_LEARNING_EVENTS_PER_WEEK,
    // What it would take to clear learning across every ad set this plan runs. Context, not a
    // demand: on most plans here it is a number the owner will decide not to spend.
    clearingDailyCents,
    resultNoun: goal.resultNoun,
    resultNounPlural: goal.resultNounPlural,
    resultsToPriceOne: RESULTS_TO_PRICE_ONE,
  };
}
