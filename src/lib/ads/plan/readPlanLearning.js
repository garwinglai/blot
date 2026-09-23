/**
 * Whether this budget gives Meta enough results a week to finish working out who to show
 * the ads to, and what it would take if not.
 *
 * ⚠️ IT SPEAKS ONLY WHEN THE ANSWER IS NO. On a plan that clears the bar there is nothing
 * for the owner to decide, and a line saying "this is fine" is the kind of reassurance that
 * trains people to skip the section that matters. Returns null when it clears, when the
 * plan has no goal cost to divide by, and on upper-funnel plans, whose learning rides on
 * impressions rather than a result count.
 *
 * ⚠️ NO ARITHMETIC OF ITS OWN. `budgetAtCost` already answers this for the research and the
 * strategy, and the whole reason it lives in business/ is that a third copy of the division
 * would drift from the other two. This reads it and names the numbers.
 *
 * Pure.
 */

import { budgetAtCost, LEARNING_EVENTS_PER_WEEK } from "@/lib/ads/business/learningBudget";
import { planDailyCents } from "@/lib/utils/budget";
import { readPlanGoal } from "./readPlanGoal";

/**
 * @param {Object} planData
 * @returns {Object|null} null when the budget clears the bar, or cannot be judged
 */
export function readPlanLearning(planData) {
  const goal = readPlanGoal(planData);
  // An upper-funnel plan has no result cost to pace against. `kind` is the reader's own
  // verdict on that, so this never has to re-decide which objectives count.
  if (!goal || goal.kind !== "profit") return null;

  const goalCostCents = goal.goalCostCents;
  // No durationDays passed: planDailyCents reads `schedule.duration_days` itself, and that
  // is the same field every other plan reader uses.
  const dailyBudgetCents = planDailyCents(planData);
  if (!goalCostCents || !dailyBudgetCents) return null;

  const at = budgetAtCost({ dailyBudgetCents, costCents: goalCostCents });
  // `clears_learning` is null when it could not be worked out, which is not the same as a
  // failure and must not print a caution.
  if (at.clears_learning !== false) return null;
  if (!at.weekly_results || !at.learning_floor_daily_cents) return null;

  return {
    weeklyResults: at.weekly_results,
    barPerWeek: LEARNING_EVENTS_PER_WEEK,
    floorDailyCents: at.learning_floor_daily_cents,
    dailyBudgetCents,
    resultNounPlural: goal.resultNounPlural,
    // How short it falls, for a surface that wants to weight the warning.
    verdict: at.budget_verdict,
  };
}
