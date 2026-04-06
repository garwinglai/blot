/**
 * Blend pixel actual CPA with industry benchmark CPA based on data quality.
 * Biased toward real data -- even 10 purchases gets 70-90% weight.
 *
 * Pure function: no API calls, no imports beyond basic math.
 */

// Blending matrix: pixelWeight by [volume][recency]
//                    < 10 purchases  |  10-30  |  30+
// Last 30 days:          0.70        |  0.90   | 1.00
// 31-90 days:            0.50        |  0.80   | 0.95
// 90+ days:              0.30        |  0.60   | 0.80
const WEIGHT_MATRIX = [
  [0.70, 0.90, 1.00], // <= 30 days
  [0.50, 0.80, 0.95], // 31-90 days
  [0.30, 0.60, 0.80], // 90+ days
];

function volumeIndex(count) {
  if (count < 10) return 0;
  if (count <= 30) return 1;
  return 2;
}

function recencyIndex(ageDays) {
  if (ageDays <= 30) return 0;
  if (ageDays <= 90) return 1;
  return 2;
}

/**
 * @param {Object} params
 * @param {number} params.pixelPurchaseCpaCents - Actual CPA from pixel data (cents)
 * @param {number} params.purchaseCount - Number of purchases in the data window
 * @param {number} params.dataAgeDays - How recent the data is (days)
 * @param {number} params.industryBenchmarkCpaCents - Benchmark CPA from playbook (cents)
 * @returns {{ blendedCpaCents: number, pixelWeight: number, source: string }}
 */
export function blendPixelCPA({ pixelPurchaseCpaCents, purchaseCount, dataAgeDays, industryBenchmarkCpaCents }) {
  const pixelWeight = WEIGHT_MATRIX[recencyIndex(dataAgeDays)][volumeIndex(purchaseCount)];
  const blendedCpaCents = Math.round(
    pixelPurchaseCpaCents * pixelWeight + industryBenchmarkCpaCents * (1 - pixelWeight)
  );
  return { blendedCpaCents, pixelWeight, source: "pixel_blend" };
}
