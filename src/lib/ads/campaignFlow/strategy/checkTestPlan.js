/**
 * Whether the test can make the call it says it will.
 *
 * The strategy names what the test compares and what judges it. When the budget can't
 * give each side enough to judge by the end of the test, the plan promises a call it
 * can't make, so it goes back to be changed however serves the owner best: what it
 * compares, what judges it, the length, or the number of sides. A test that compares
 * nothing always records, and a thin one is told what its read is worth. Pure.
 */
import { RESULTS_TO_CALL } from "../research/testReads";

const NOUN = { SALES: "sale", LEADS: "lead" };
const count = (n) => Number(n).toLocaleString("en-US");

export function checkTestPlan({ strategy, math }) {
  const plan = strategy.test_plan;
  const errors = [];
  const warnings = [];
  if (!plan || math.results_over_test == null) return { errors, warnings };

  const noun = NOUN[strategy.objective] || "result";
  const side = plan.compares === "angles" ? "angle" : "ad";
  const days = strategy.duration_days;

  if (plan.compares !== "nothing" && math.sides_compared < 2) {
    errors.push(`The test plan compares ${plan.compares}, but the strategy has one ${side}. Compare nothing, or add a second ${side}.`);
  } else if (plan.compares !== "nothing" && plan.judged_on === "results" && math.results_per_side < RESULTS_TO_CALL) {
    errors.push(`The test plan calls the winning ${side} on ${noun}s, but each ${side} gets about ${math.results_per_side} in ${days} days, and a call takes about ${RESULTS_TO_CALL} each: about ${math.days_until_results_call} days at this budget. Change what it compares or judges on, the length, or the number of ${side}s, whichever serves the owner best.`);
  } else if (plan.judged_on === "views_then_results" && math.views_per_side != null && math.views_per_side < math.min_views_to_compare) {
    errors.push(`The test plan makes an early call on attention, but each ${plan.compares === "angles" ? "angle" : "ad"} is seen about ${count(math.views_per_side)} times in ${days} days, and a call takes about ${count(math.min_views_to_compare)}: about ${math.days_until_views_call} days at this budget. Change what it compares, the length, or the number of ${side}s.`);
  }

  if (math.results_over_test < RESULTS_TO_CALL) {
    warnings.push({ code: "few_results_overall", say: `The whole test buys about ${math.results_over_test} ${noun}s, so the cost per ${noun} it finds is an early signal to adjust from, not yet a number to plan on.` });
  }
  return { errors, warnings };
}
