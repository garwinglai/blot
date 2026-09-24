/**
 * The truth about this budget: what it buys, and whether that is enough to learn anything.
 *
 * ⚠️ THE GRADE IS ABOUT WHAT THE MONEY CAN TEACH, NOT WHETHER IT IS A LOT OF MONEY. Meta's
 * learning bar is 50 results a week, so a $94 signup needs about $670 a day to clear it —
 * which would grade almost every sensible plan in this product "inadequate" and mean nothing.
 * What an owner actually needs to know is whether 30 days of this budget produces a first
 * honest read, and that floor is 10 results, not 50. So the bar it is graded against is the
 * one the campaign is actually trying to clear.
 *
 * ⚠️ THE REASON IS BLOT'S OWN SENTENCE, NOT ONE ASSEMBLED HERE. `commitment.duration_why` is
 * written at plan time with the whole picture in view — the goal cost, the pace, what the
 * window will and will not settle — and rewriting a worse version of it from three numbers is
 * how a page ends up arguing with the plan it is displaying.
 *
 * Pure.
 */

import { RESULTS_TO_PRICE_ONE } from "@/lib/ads/business/resultFloors";
import { budgetAtCost } from "@/lib/ads/business/learningBudget";
import { planDailyCents } from "@/lib/utils/budget";
import { readPlanGoal } from "./readPlanGoal";

const pos = (n) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null);

/** What the grade says, in the owner's terms rather than Meta's. */
const GRADE = {
  strong: { label: "Good budget", tone: "sage" },
  workable: { label: "Enough to learn from", tone: "sage" },
  thin: { label: "Thin budget", tone: "amber" },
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
   * screen. The pace is what the budget buys per day, so it is computed from the budget.
   */
  const perWeek = Math.round(((dailyCents / costCents) * 7) * 10) / 10;

  const at = budgetAtCost({ dailyBudgetCents: dailyCents, costCents });
  // Clears Meta's own bar, so nothing about pace needs saying at all.
  const grade = at.clears_learning === true
    ? "strong"
    : expected >= RESULTS_TO_PRICE_ONE ? "workable" : "thin";

  return {
    grade,
    ...GRADE[grade],
    dailyCents,
    days,
    totalCents,
    costCents,
    expected,
    perWeek,
    resultNoun: goal.resultNoun,
    resultNounPlural: goal.resultNounPlural,
    // Blot's own sentence on why this window and this pace. Absent on older plans.
    why: typeof planData?.commitment?.duration_why === "string" ? planData.commitment.duration_why : null,
    // What a first honest read costs, so a thin plan can say what it is short OF.
    resultsToPriceOne: RESULTS_TO_PRICE_ONE,
  };
}
