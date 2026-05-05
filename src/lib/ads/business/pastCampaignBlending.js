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
// Volume threshold shifted to 50+ (2026-05-05) to match Meta's per-ad-set
// learning-phase exit floor — past data only fully replaces industry once
// the user has cleared learning at least once on the relevant objective.
//                    < 10 events  |  10-50  |  50+
// 0-30 days:            0.60      |  0.80   | 0.85
// 31-90 days:           0.40      |  0.65   | 0.80
// 91-180 days:          0.15      |  0.30   | 0.50
// 181-365 days:         0.05      |  0.15   | 0.25
// 365+ days:            0.00      |  0.05   | 0.10
const WEIGHT_MATRIX = [
  [0.60, 0.80, 0.85],
  [0.40, 0.65, 0.80],
  [0.15, 0.30, 0.50],
  [0.05, 0.15, 0.25],
  [0.00, 0.05, 0.10],
];

// Hard cap applied after the matrix lookup and the objective cap (2026-05-05).
// Retains a minimum 15% industry weight even at maximum past-data confidence
// — protects against anchoring on a one-off lucky campaign by always carrying
// a non-trivial industry hedge.
const MAX_PAST_WEIGHT = 0.85;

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
  if (count <= 50) return 1;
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
  weight = Math.min(weight, cap, MAX_PAST_WEIGHT);

  const blendedCpaCents = Math.round(
    cpaCents * weight + industryBenchmarkCpaCents * (1 - weight)
  );
  return { blendedCpaCents, pastWeight: weight, source: "past_campaign_blend" };
}

// ── Multi-metric Bayesian blending (master §25 Phase E generalization) ──────

// Source: master §6 — direction inverts between cost and rate metrics |
// confidence: HIGH. Cost metrics (CPA, CPM, CPC): past being WORSE means
// past > industry → dampen. Rate metrics (CTR, CVR, hook_rate, LPV/click,
// ATC/LPV, Purchase/ATC): past being WORSE means past < industry → dampen.
const COST_METRICS = new Set(["cpa_cents", "cpm_cents", "cpc_cents"]);
const RATE_METRICS = new Set([
  "ctr_pct", "cvr_pct", "hook_rate_pct",
  "lpv_rate_pct", "atc_per_lpv_pct", "purchase_per_atc_pct",
]);

function dampenCost(weight, pastValue, industryValue) {
  if (!industryValue || industryValue <= 0) return weight;
  const ratio = pastValue / industryValue;
  if (ratio <= 1.0) return weight;          // past at-or-better than industry
  if (ratio <= 1.5) return weight * 0.75;
  return weight * 0.50;
}

function dampenRate(weight, pastValue, industryValue) {
  if (!industryValue || industryValue <= 0) return weight;
  const ratio = pastValue / industryValue;
  if (ratio >= 1.0) return weight;          // past at-or-better than industry
  if (ratio >= 0.67) return weight * 0.75;  // 2/3 of industry
  return weight * 0.50;
}

/**
 * Per-metric Bayesian blend of past performance with the answering layer's
 * benchmark value. Reuses the same WEIGHT_MATRIX and OBJECTIVE_WEIGHT_CAP
 * as blendPastCPA so behavior stays consistent across the codebase.
 *
 * @param {Object} params
 * @param {number} params.pastValue - Past observed value (cents for cost metrics, pct for rate)
 * @param {number} params.eventCount - Denominator count (interpretation depends on metric)
 * @param {number} params.dataAgeDays - How recent the past data is
 * @param {number} params.industryBenchmarkValue - Benchmark value from waterfall layer
 * @param {string} params.metric - One of COST_METRICS or RATE_METRICS keys
 * @param {string} [params.objectiveKey] - Meta objective key (default OUTCOME_SALES)
 * @returns {{ blendedValue: number, pastWeight: number, source: string }}
 */
export function blendPastMetric({
  pastValue, eventCount, dataAgeDays, industryBenchmarkValue,
  metric, objectiveKey = "OUTCOME_SALES",
}) {
  const isCost = COST_METRICS.has(metric);
  const isRate = RATE_METRICS.has(metric);
  if (!isCost && !isRate) {
    return { blendedValue: industryBenchmarkValue, pastWeight: 0, source: "past_campaign_blend_unknown_metric" };
  }

  let weight = WEIGHT_MATRIX[recencyIndex(dataAgeDays)][volumeIndex(eventCount)];
  weight = isCost
    ? dampenCost(weight, pastValue, industryBenchmarkValue)
    : dampenRate(weight, pastValue, industryBenchmarkValue);
  const cap = OBJECTIVE_WEIGHT_CAP[objectiveKey] ?? 1.0;
  weight = Math.min(weight, cap, MAX_PAST_WEIGHT);

  const blendedValue = pastValue * weight + industryBenchmarkValue * (1 - weight);
  return { blendedValue, pastWeight: weight, source: "past_campaign_blend" };
}
