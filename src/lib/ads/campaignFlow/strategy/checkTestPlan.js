/**
 * Whether the test plan fits the strategy, and what its watch window can show.
 *
 * Comparing sides needs at least two of them: that is a contradiction and goes back. How
 * much data the window brings in is a tradeoff the owner hears, never a reason to change
 * the window. Calls are made when the data gets there, inside the window or after it, and
 * a window stretched until the math reaches a call stops being a horizon the owner can
 * plan around and becomes the formula's. Pure.
 */
import { RESULTS_TO_CALL } from "../research/testReads";

const NOUN = { SALES: "sale", LEADS: "lead" };
const count = (n) => Number(n).toLocaleString("en-US");

export function checkTestPlan({ strategy, math }) {
  const plan = strategy.test_plan;
  const errors = [];
  const warnings = [];
  if (!plan || math.results_over_window == null) return { errors, warnings };

  const noun = NOUN[strategy.objective] || "result";
  const side = plan.compares === "angles" ? "angle" : "ad";
  const days = strategy.duration_days;

  if (plan.compares !== "nothing" && math.sides_compared < 2) {
    errors.push(`The test plan compares ${plan.compares}, but the strategy has one ${side}. Compare nothing, or add a second ${side}.`);
  } else if (plan.compares !== "nothing" && plan.judged_on === "results" && math.results_per_side < RESULTS_TO_CALL) {
    warnings.push({ code: "call_after_window", say: `At the goal cost each ${side} brings in about ${math.results_per_side} ${noun}s over the ${days}-day window, and calling a winner takes about ${RESULTS_TO_CALL} each, so the window gives an early read and the call comes once the data gets there.` });
  } else if (plan.judged_on === "views_then_results" && math.views_per_side != null && math.views_per_side < math.min_views_to_compare) {
    warnings.push({ code: "attention_read_after_window", say: `Each ${side} is seen about ${count(math.views_per_side)} times over the ${days}-day window, and comparing how they pull attention takes about ${count(math.min_views_to_compare)}, so that read comes once the views get there.` });
  }

  if (math.results_over_window < RESULTS_TO_CALL) {
    warnings.push({ code: "few_results_overall", say: `The whole ${days}-day window brings in about ${math.results_over_window} ${noun}s, so the cost per ${noun} it finds is an early signal to adjust from, not yet a number to plan on.` });
  }
  return { errors, warnings };
}
