/**
 * What a budget buys at a goal cost — the one piece of arithmetic behind every volume claim
 * Blot makes about a campaign.
 *
 * ⚠️ IT IS SHARED BECAUSE THE PLAN AND THE READ HAVE TO AGREE, AND THEY ARE COMPUTED MONTHS
 * APART. `computeStrategyMath` runs it once at plan time to say "this window brings in about 24
 * leads, 12 per angle"; `repriceCommitment` runs it again at every read to say what that promise
 * means under whatever the campaign is ACTUALLY running on now. Two copies of this would drift
 * the first time someone adjusted a floor, and the owner would be told two different volumes for
 * one campaign — which is the class of bug `resultFloors.js` exists to close.
 *
 * ⚠️ IT SAYS NOTHING ABOUT WHETHER THE GOAL IS RIGHT. Cost per result is a market price, not a
 * function of budget: halving the spend does not make a lead cheaper, it buys fewer of them. So
 * a settings change re-derives the VOLUME and leaves the goal alone. Whether the goal itself
 * still holds is a judgment about evidence, and it belongs to Blot at read time.
 *
 * Pure. Null goal or budget returns nulls rather than zeros — "not computable" and "none" are
 * different answers and a zero here would read as a real forecast of nothing.
 */

import { RESULTS_TO_CALL_A_WINNER, RESULTS_TO_PRICE_ONE } from "./resultFloors";
import { normalizeToBlotObjective } from "./objectiveMapping";

/**
 * How many results one cost buys. An awareness cost is per 1,000 people reached, the unit the
 * market quotes it in, so its count is people and each cost buys a thousand of them.
 */
export function resultsPerCost(objective) {
  return normalizeToBlotObjective(objective) === "AWARENESS" ? 1000 : 1;
}

/**
 * @param {Object} args
 * @param {number|null} args.dailyBudgetCents
 * @param {number|null} args.durationDays
 * @param {number|null} args.goalCostCents  what one result should cost
 * @param {number} [args.adCount]  ads sharing the budget
 * @param {number} [args.sides]    what the test compares (angles, ads, or 1 for neither)
 * @param {number} [args.resultsPer]  results one cost buys (resultsPerCost)
 * @returns {{ over_window, per_ad, per_side, each_ad_readable, each_side_callable, window_prices_one }}
 */
export function projectResultsAtGoal({
  dailyBudgetCents = null,
  durationDays = null,
  goalCostCents = null,
  adCount = 1,
  sides = 1,
  resultsPer = 1,
} = {}) {
  const budget = Number(dailyBudgetCents) || 0;
  const days = Number(durationDays) || 0;
  const cost = Number(goalCostCents) || 0;
  const ads = Math.max(1, Number(adCount) || 1);
  const compared = Math.max(1, Number(sides) || 1);

  if (!(budget > 0 && days > 0 && cost > 0)) {
    return {
      over_window: null, per_ad: null, per_side: null,
      each_ad_readable: null, each_side_callable: null, window_prices_one: null,
    };
  }

  const overWindow = Math.floor((budget * days * (Number(resultsPer) || 1)) / cost);
  const perAd = Math.floor(overWindow / ads);
  const perSide = Math.floor(overWindow / compared);
  return {
    over_window: overWindow,
    per_ad: perAd,
    per_side: perSide,
    // Enough per ad to compare it against another — the floor the plan promises the owner.
    each_ad_readable: perAd >= RESULTS_TO_CALL_A_WINNER,
    each_side_callable: perSide >= RESULTS_TO_CALL_A_WINNER,
    // Enough in total to trust ONE cost-per-result figure, which is the looser, earlier read.
    window_prices_one: overWindow >= RESULTS_TO_PRICE_ONE,
  };
}
