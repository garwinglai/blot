/**
 * Whether the test plan fits the strategy, and what its watch window can show.
 *
 * Comparing sides needs at least two of them: that is a contradiction and goes back. How
 * much data the window brings in is a tradeoff the owner hears, never a reason to change
 * the window. Calls are made when the data gets there, inside the window or after it, and
 * a window stretched until the math reaches a call stops being a horizon the owner can
 * plan around and becomes the formula's. Pure.
 */
import { RESULTS_TO_CALL, RESULTS_TO_PRICE } from "../research/testReads";

const NOUN = { SALES: "sale", LEADS: "lead" };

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
  } else if (plan.compares !== "nothing" && math.results_per_side < RESULTS_TO_CALL) {
    // ⚠️ NO LONGER GATED ON judged_on, WHICH IS GONE. It used to fire only for a plan that
    // had forecast "results", and a plan that had forecast an early click-rate call got a
    // different warning about views instead — so the one case that most needed saying (the
    // window will not reach a call) was silently skipped for exactly the thin budgets that
    // could not reach one. Every comparison is judged on results now, so every short window
    // says so.
    warnings.push({ code: "call_after_window", say: callAfterWindow({ math, side, noun, days }) });
  }

  if (math.results_over_window < RESULTS_TO_PRICE) {
    warnings.push({ code: "few_results_overall", say: `The whole ${days}-day window brings in about ${math.results_over_window} ${noun}s, so the cost per ${noun} it finds is an early signal to adjust from, not yet a number to plan on.` });
  }
  return { errors, warnings };
}

/**
 * How long the call actually takes, not just that it takes longer than the window.
 *
 * ⚠️ "THE CALL COMES ONCE THE DATA GETS THERE" IS NOT A FACT AN OWNER CAN ACT ON. It sounds
 * like a short wait. On a live plan projecting 12 per side against a bar of 25 it was another
 * month, and the owner was deciding whether to fund the run on that sentence. So it says the
 * number, and the one lever that costs nothing: fewer sides split the same budget fewer ways.
 *
 * ⚠️ AND IT CONNECTS TO LEARNING, WHICH THE BUDGET WARNING RAISES SEPARATELY. Meta needs 50 a
 * week per ad set to finish learning, and most owners at a real budget never clear it — so the
 * count arriving is not the same as the count being stable, and a first call at a thin budget
 * is a lean rather than a verdict.
 */
function callAfterWindow({ math, side, noun, days }) {
  const perSide = math.results_per_side;
  const reached = `At the goal cost each ${side} brings in about ${perSide} ${noun}s over the ${days}-day window, and calling a winner takes about ${RESULTS_TO_CALL} each.`;
  const daysToCall = perSide > 0 && days > 0 ? Math.ceil((RESULTS_TO_CALL * days) / perSide) : null;
  // One fewer side leaves the rest proportionally more of the same budget. Only worth saying
  // when there is a side to drop and dropping it actually gets there sooner.
  const fewer = math.sides_compared > 2 ? math.sides_compared - 1 : null;
  const fewerDays = fewer && perSide > 0 && days > 0
    ? Math.ceil((RESULTS_TO_CALL * days) / (perSide * (math.sides_compared / fewer)))
    : null;
  const pace = daysToCall
    ? ` At this pace that is about ${daysToCall} days, so the window gives an early read and the call lands after it.`
    : " The window gives an early read and the call comes once the data gets there.";
  const lever = fewerDays && daysToCall && fewerDays < daysToCall
    ? ` Comparing ${fewer} instead of ${math.sides_compared} splits the same budget fewer ways and gets there in about ${fewerDays} days.`
    : "";
  const settle = math.clears_learning === false
    ? " While delivery is learning-limited that count settles slowly, so treat the first call as a lean and let it hold for a few days before acting on it."
    : "";
  return `${reached}${pace}${lever}${settle}`;
}
