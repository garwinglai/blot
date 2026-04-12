/**
 * pastCampaignBlending — blend past Meta campaign CPA with industry benchmarks
 * based on data quality (recency × event count). Used by computeBudgetImpact
 * and budgetPacingPlaybook for the legacy budget step "events per week" math.
 *
 * NOTE: This file was previously named pixelAwareCPA.js, but it never operated
 * on pixel events directly — it always used aggregated campaign metrics. The
 * name was a misleading leftover. Renamed 2026-04 for honesty.
 *
 * Two parallel implementations exist for blending past with industry:
 *   1. This file (matrix-based, CPA only) — used by the legacy budget step
 *   2. rollupMetricsFromCampaigns.resolveCalibratedMetrics (logistic-based,
 *      multi-metric with directional dampening) — used by the new profitability
 *      check pipeline
 * They serve different code paths and intentionally use different math.
 *
 * Pure function: no API calls, no imports beyond basic math.
 */

// Blending matrix: pastWeight by [recency][volume]
//                    < 10 events  |  10-30  |  30+
// 0-30 days:            0.70      |  0.90   | 1.00
// 31-90 days:           0.50      |  0.80   | 0.95
// 91-180 days:          0.20      |  0.40   | 0.60
// 181-365 days:         0.10      |  0.20   | 0.30
// 365+ days:            0.00      |  0.05   | 0.10
const WEIGHT_MATRIX = [
  [0.70, 0.90, 1.00],
  [0.50, 0.80, 0.95],
  [0.20, 0.40, 0.60],
  [0.10, 0.20, 0.30],
  [0.00, 0.05, 0.10],
];

const OBJECTIVE_WEIGHT_CAP = {
  OUTCOME_SALES: 1.00,
  OUTCOME_LEADS: 1.00,
  OUTCOME_APP_PROMOTION: 0.90,
  OUTCOME_TRAFFIC: 0.60,
  OUTCOME_ENGAGEMENT: 0.60,
  OUTCOME_AWARENESS: 0.50,
};

function volumeIndex(count) {
  if (count < 10) return 0;
  if (count <= 30) return 1;
  return 2;
}

function recencyIndex(ageDays) {
  if (ageDays <= 30) return 0;
  if (ageDays <= 90) return 1;
  if (ageDays <= 180) return 2;
  if (ageDays <= 365) return 3;
  return 4;
}

function directionalDampen(pastWeight, pastCpaCents, industryCpaCents) {
  if (!industryCpaCents || industryCpaCents <= 0) return pastWeight;
  const ratio = pastCpaCents / industryCpaCents;
  if (ratio <= 1.0) return pastWeight;
  if (ratio <= 1.5) return pastWeight * 0.75;
  return pastWeight * 0.50;
}

/**
 * @param {Object} params
 * @param {number} params.pastCpaCents - Actual CPA from past Meta campaigns (cents)
 * @param {number} params.eventCount - Number of conversion events in the data window
 * @param {number} params.dataAgeDays - How recent the data is (days)
 * @param {number} params.industryBenchmarkCpaCents - Benchmark CPA from playbook (cents)
 * @param {string} [params.objectiveKey] - Meta objective key (default OUTCOME_SALES)
 * @param {number} [params.pastPurchaseCpaCents] - Legacy alias for pastCpaCents
 * @param {number} [params.purchaseCount] - Legacy alias for eventCount
 * @returns {{ blendedCpaCents: number, pastWeight: number, source: string }}
 */
export function blendPastCPA({
  pastCpaCents, eventCount, dataAgeDays, industryBenchmarkCpaCents,
  objectiveKey = "OUTCOME_SALES",
  pastPurchaseCpaCents, purchaseCount,
}) {
  const cpaCents = pastCpaCents ?? pastPurchaseCpaCents;
  const count = eventCount ?? purchaseCount;

  let weight = WEIGHT_MATRIX[recencyIndex(dataAgeDays)][volumeIndex(count)];
  weight = directionalDampen(weight, cpaCents, industryBenchmarkCpaCents);
  const cap = OBJECTIVE_WEIGHT_CAP[objectiveKey] ?? 1.0;
  weight = Math.min(weight, cap);

  const blendedCpaCents = Math.round(
    cpaCents * weight + industryBenchmarkCpaCents * (1 - weight)
  );
  return { blendedCpaCents, pastWeight: weight, source: "past_campaign_blend" };
}
