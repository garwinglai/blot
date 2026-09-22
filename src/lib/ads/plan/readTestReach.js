/**
 * Whether this campaign's own numbers can reach the decision it promises.
 *
 * ⚠️ THE PLAN PROMISED A CALL ITS ARITHMETIC FORBIDS, IN THREE PLACES AT ONCE. Live plan
 * 01c06d32, one JSON object: a watch-plan trigger reading "one angle clearly cheaper per
 * signup over about 25 results", two keys above it `results_per_side_expected: 7`. The
 * Timeline said "Read results and cut, days 7 to 14" in hardcoded copy that prints on
 * every plan whatever the data supports, and the strategy's tradeoff said the call "comes
 * once the data gets there" — which was another 78 days.
 *
 * Three surfaces, three authors, one contradiction, because nobody had written down the
 * question. This is that question, answered once. It does not forbid the campaign: a
 * thin budget that will not reach a winner is a perfectly good way to learn what a result
 * costs. It forbids the PROMISE.
 *
 * ⚠️ DERIVED FROM THE LIVE SETTINGS, NOT FROM `results_per_side_expected`. The commitment
 * stores that figure, and it is the promise made at launch; the goal is immutable while
 * volumes re-derive, so a stored per-side count against a changed budget describes a
 * campaign nobody is running. Same rule and same reason as readPlanGoal.
 *
 * Pure.
 */

import { readCommitment } from "@/lib/ads/plan/planCommitment";
import { projectResultsAtGoal } from "@/lib/ads/business/projectResultsAtGoal";
import { RESULTS_TO_CALL_A_WINNER } from "@/lib/ads/business/resultFloors";

const int = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : null);

export function readTestReach(planData) {
  const c = readCommitment(planData);
  const compares = c?.test?.compares || null;
  // "nothing" is a legitimate plan: one angle, no comparison, and no call to promise.
  if (!compares || compares === "nothing") return null;

  const sides = int(c.test.sides_compared);
  const days = int(planData?.schedule?.duration_days) ?? int(c.duration_days);
  if (!sides || sides < 2 || !days) return null;

  /**
   * ⚠️ THE SAME FUNCTION THE PLAN SIZED ITSELF WITH, shared so a third copy of one
   * division cannot drift from the other two (`computeStrategyMath` at plan time,
   * `repriceCommitment` at read time). That is the whole reason it lives in business/.
   */
  const at = projectResultsAtGoal({
    dailyBudgetCents: planData?.daily_budget_cents ?? planData?.budget_cents ?? null,
    durationDays: days,
    goalCostCents: c.goal_cost_per_result_cents,
    sides,
  });
  const perSide = int(at.per_side);
  if (!perSide) return null;

  const toCall = int(c.test.results_to_call) ?? RESULTS_TO_CALL_A_WINNER;
  const reachesCall = perSide >= toCall;
  // At this pace. Not a date the call lands on — calls come when the data does, and a
  // window stretched until the math reaches one stops being the owner's horizon.
  const daysToCall = perSide > 0 ? Math.ceil((toCall * days) / perSide) : null;

  return {
    compares,
    side: compares === "angles" ? "angle" : "ad",
    sides,
    perSide,
    toCall,
    durationDays: days,
    reachesCall,
    daysToCall: reachesCall ? null : daysToCall,
    // The one lever that costs nothing: fewer sides split the same budget fewer ways.
    // Only worth naming above the two-side floor, and only when it actually gets there
    // sooner. Below that there is nothing to drop and saying so would be noise.
    fewerSides: !reachesCall && sides > 2 && perSide > 0
      ? { sides: sides - 1, daysToCall: Math.ceil((toCall * days) / (perSide * (sides / (sides - 1)))) }
      : null,
  };
}

/**
 * What the read phase can honestly claim. ⚠️ THE TIMELINE USED TO PROMISE THE CUT
 * UNCONDITIONALLY — "Angles clearly behind are stopped. Their budget moves to the ones
 * working." — on a plan projecting 7 per side against a bar of 25.
 */
export function readPhaseDetail(reach) {
  if (!reach || reach.reachesCall) {
    return "Angles clearly behind are stopped. Their budget moves to the ones working.";
  }
  return `Cost per result gets its first honest read. Naming a winning ${reach.side} takes about ${reach.toCall} results each and this budget brings in about ${reach.perSide}, so that call comes later.`;
}
