/**
 * Is a thin ad a loser, or just a small sample? Measured, not judged.
 *
 * Below about 10 results a cost per result is too noisy to call, and an ad that spent $24 for 2
 * leads may be fine. But an ad that spent $40 for 0 leads, where a lead normally costs $8, is not
 * noise. The difference is how likely a count that low would be if the ad were performing at a
 * reasonable price. That likelihood is what this puts on the fact sheet, next to each ad and ad
 * set, so the model can tell the two apart (it used to be a hard gate in the guard that blocked
 * every pause below 10 results, and could never fire on a lead campaign with no break-even).
 *
 * The reference price, best first: break-even (the owner's real economics), then the campaign's
 * goal, then the campaign's own cost per result once that rests on enough results to mean
 * something. With none of them there is nothing to measure against, and the field is absent.
 */

import { RESULTS_TO_PRICE_ONE } from "@/lib/ads/business/resultFloors";

/** The price a result "should" cost on this campaign, and what that price rests on. */
export function referencePrice(economics = {}) {
  if (economics.breakeven_cpa_cents > 0) return { cents: economics.breakeven_cpa_cents, basis: "break_even" };
  if (economics.goal_cost_per_result_cents > 0) return { cents: economics.goal_cost_per_result_cents, basis: "goal" };
  if (economics.result_cost_cents > 0 && (economics.results || 0) >= RESULTS_TO_PRICE_ONE) {
    return { cents: economics.result_cost_cents, basis: "campaign_average" };
  }
  return null;
}

/** P(X <= k) for X ~ Poisson(lambda), summed in log space so a large lambda cannot underflow. */
export function chanceOfAtMost(k, lambda) {
  if (!(lambda > 0)) return 1;
  let logTerm = -lambda;
  let total = Math.exp(logTerm);
  for (let i = 1; i <= k; i++) {
    logTerm += Math.log(lambda) - Math.log(i);
    total += Math.exp(logTerm);
  }
  return Math.min(1, total);
}

/**
 * What the spend would usually have bought at the reference price, and how often a result count
 * this low turns up by chance when the ad really performs at that price.
 */
export function resultsVsReference(entity, reference) {
  const spend = Number(entity?.spend) || 0;
  if (!reference || spend <= 0) return null;
  const results = Number(entity?.conversions) || 0;
  const expected = spend / reference.cents;
  return {
    reference_cents: reference.cents,
    basis: reference.basis,
    expected_results: Math.round(expected * 10) / 10,
    results,
    chance_this_few_pct: Math.round(chanceOfAtMost(results, expected) * 1000) / 10,
  };
}

/** Attach the measurement to every ad and ad set that spent. */
export function attachResultOdds(entities = [], economics = {}) {
  const reference = referencePrice(economics);
  if (!reference) return;
  for (const e of entities) {
    const odds = resultsVsReference(e, reference);
    if (odds) e.results_vs_reference = odds;
  }
}
