/**
 * The plan's two numbers as ranges, for the title of the campaign draft.
 *
 * ⚠️ RANGES, NOT POINTS (owner's call, 2026-09-28). Both numbers are estimates until real results
 * land, and a single figure reads as a promise an owner holds Blot to. So:
 *   EXPECTED  the market's range around what a result costs, and the results the budget buys across it
 *   GOAL      the goal and anything better. When it aims at break-even below the best the market has
 *             shown, the range runs from that realistic goal down to break-even.
 *
 * Counts follow the plan's CURRENT budget and window: a budget change moves how many results the
 * money buys, never what a result costs. Pure.
 */
import { readCommitment, currentSettings } from "./planCommitment";
import { projectResultsAtGoal, resultsPerCost } from "@/lib/ads/business/projectResultsAtGoal";
import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";

const NOUN = { LEADS: "lead", SALES: "sale", APP_PROMOTION: "install", TRAFFIC: "visit", ENGAGEMENT: "engagement" };

/**
 * What a result is called: `noun` after "per", `plural` after a count, `short` after a slash.
 * Awareness is priced per 1,000 people reached and counted in people.
 */
export function resultUnit(objective) {
  if (normalizeToBlotObjective(objective) === "AWARENESS") {
    return { noun: "1,000 people reached", plural: "people reached", short: "1k people" };
  }
  const noun = NOUN[normalizeToBlotObjective(objective)] || "result";
  return { noun, plural: `${noun}s`, short: noun };
}

export function readPlanNumbers(planData) {
  const c = readCommitment(planData);
  if (!c) return null;
  const now = currentSettings(planData);
  const count = (cost) => projectResultsAtGoal({
    dailyBudgetCents: now.daily_budget_cents, durationDays: now.duration_days, goalCostCents: cost,
    resultsPer: resultsPerCost(planData?.objective),
  }).over_window;
  // Cheaper results buy more of them, so the count runs the other way from the cost.
  const span = (cheap, dear) => ({ cost: { low: cheap, high: dear }, results: { low: count(dear), high: count(cheap) } });

  const exp = c.expected_cost_per_result_cents;
  const range = c.expected_range;
  const expected = exp ? span(range?.low || exp, range?.high || exp) : null;

  const aim = c.goal_cost_per_result_cents;
  const realistic = c.goal_realistic?.cost_per_result_cents || null;
  const goal = {
    ...span(aim, realistic || aim),
    // No realistic goal means "this or better": the goal is a floor on results, not a forecast.
    or_better: !realistic,
    roas: c.goal_roas ?? null,
    break_even_cents: realistic ? aim : null,
    realistic_cents: realistic,
  };

  return {
    unit: resultUnit(planData?.objective),
    window_days: now.duration_days,
    expected,
    goal,
  };
}
