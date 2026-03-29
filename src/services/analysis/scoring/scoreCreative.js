/**
 * Signal 6: Creative Comparison — rank ads within ad set by KPI.
 * Uses chi-square test with min 500 impressions.
 */

import { chiSquareTest, hasSignificantWinner, SIGNIFICANCE_THRESHOLDS } from "@/playbooks/statisticalSignificancePlaybook";

export function scoreCreative(adMetrics) {
  if (!adMetrics || adMetrics.length < 2) {
    return { signal: "creative", status: "insufficient_data", winners: [], losers: [], testResults: [] };
  }

  // Filter to ads with enough impressions
  const eligible = adMetrics.filter((ad) => (ad.impressions || 0) >= SIGNIFICANCE_THRESHOLDS.MIN_IMPRESSIONS);
  if (eligible.length < 2) {
    return { signal: "creative", status: "insufficient_data", winners: [], losers: [], testResults: [] };
  }

  // Sort by conversion rate (descending)
  const sorted = [...eligible].sort((a, b) => {
    const rateA = a.impressions > 0 ? (a.conversions || 0) / a.impressions : 0;
    const rateB = b.impressions > 0 ? (b.conversions || 0) / b.impressions : 0;
    return rateB - rateA;
  });

  const best = sorted[0];
  const testResults = [];
  const winners = [];
  const losers = [];

  // Compare each ad against the best performer
  for (let i = 1; i < sorted.length; i++) {
    const challenger = sorted[i];
    const result = chiSquareTest(
      challenger.conversions || 0, challenger.impressions,
      best.conversions || 0, best.impressions
    );
    testResults.push({ adId: challenger.entity_id, ...result });

    if (hasSignificantWinner(result)) {
      if (result.outperformancePct > 0) {
        winners.push({ adId: best.entity_id, kpi: (best.conversions || 0) / best.impressions });
        losers.push({ adId: challenger.entity_id, kpi: (challenger.conversions || 0) / challenger.impressions });
      }
    }
  }

  const status = winners.length > 0 || losers.length > 0 ? "differentiated" : "uniform";
  // Ensure the best ad is always in winners if any differentiation was found
  if (status === "differentiated" && !winners.find((w) => w.adId === best.entity_id)) {
    winners.unshift({ adId: best.entity_id, kpi: (best.conversions || 0) / best.impressions });
  }

  return { signal: "creative", status, winners, losers, testResults };
}
