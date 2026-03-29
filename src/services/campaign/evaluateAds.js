/**
 * Ad-level performance evaluator — compares individual ads within an ad set.
 * Determines which creatives are winning/losing using chi-square test.
 * Pure function. No DB calls.
 */

import { chiSquareTest, hasSignificantWinner, SIGNIFICANCE_THRESHOLDS } from "@/playbooks/statisticalSignificancePlaybook";

const MIN_DAYS = 3;

/**
 * Evaluate ads within an ad set to find creative winners/losers.
 * @param {{ ads: Array<{ id, impressions, conversions, ctr, cpa_cents, days_running }> }} params
 * @returns {{ winners: Array, losers: Array, inconclusive: Array }}
 */
export function evaluateAds({ ads }) {
  if (!ads || ads.length < 2) {
    return { winners: [], losers: [], inconclusive: ads || [] };
  }

  // Filter ads with minimum data
  const ready = ads.filter(
    (ad) => ad.impressions >= SIGNIFICANCE_THRESHOLDS.MIN_IMPRESSIONS && ad.days_running >= MIN_DAYS
  );
  const notReady = ads.filter(
    (ad) => ad.impressions < SIGNIFICANCE_THRESHOLDS.MIN_IMPRESSIONS || ad.days_running < MIN_DAYS
  );

  if (ready.length < 2) {
    return { winners: [], losers: [], inconclusive: ads };
  }

  // Sort by conversion rate descending to find best performer
  const sorted = [...ready].sort((a, b) => {
    const rateA = a.impressions > 0 ? a.conversions / a.impressions : 0;
    const rateB = b.impressions > 0 ? b.conversions / b.impressions : 0;
    return rateB - rateA;
  });

  const best = sorted[0];
  const winners = [];
  const losers = [];
  const inconclusive = [...notReady];

  // Compare every other ad against the best performer
  for (const ad of sorted.slice(1)) {
    const result = chiSquareTest(ad.conversions, ad.impressions, best.conversions, best.impressions);
    if (hasSignificantWinner(result) && result.outperformancePct > 0) {
      // Best is significantly better than this ad
      losers.push({ ...ad, chiSquareResult: result, reason: `${Math.abs(result.outperformancePct).toFixed(0)}% worse than top performer` });
    } else {
      inconclusive.push({ ...ad, chiSquareResult: result });
    }
  }

  // Best performer is a winner only if it significantly beat at least one other
  if (losers.length > 0) {
    const vsWorst = chiSquareTest(sorted[sorted.length - 1].conversions, sorted[sorted.length - 1].impressions, best.conversions, best.impressions);
    winners.push({ ...best, chiSquareResult: vsWorst, reason: `Best performer, ${losers.length} ad(s) significantly worse` });
  } else {
    inconclusive.unshift(best);
  }

  return { winners, losers, inconclusive };
}
