/**
 * Statistical significance playbook — chi-square test for creative comparison.
 * Uses 1 DOF chi-square approximation (no external library).
 *
 * Sources:
 * - Standard statistical methods for A/B testing
 * - Meta Ads best practices: 500+ impressions for reliable comparison
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-03-27",
  nextReviewDue: "2026-06-27",
  sources: [
    { name: "Statistical Methods", url: "https://en.wikipedia.org/wiki/Chi-squared_test", accessed: "2026-03-27" },
    { name: "Meta Ads Help", url: "https://www.facebook.com/business/help", accessed: "2026-03-27" },
  ],
  valuesToVerify: ["SIGNIFICANCE_THRESHOLDS"],
};

export const SIGNIFICANCE_THRESHOLDS = {
  MIN_IMPRESSIONS: 500,
  P_VALUE: 0.05,
  MIN_OUTPERFORMANCE_PCT: 15, // Winner must outperform by at least 15%
};

/**
 * Approximate p-value for chi-square statistic with 1 degree of freedom.
 * Uses the relationship: p = erfc(sqrt(chiSq/2)) with rational approximation.
 * Accurate to ~3 decimal places, sufficient for 0.05 threshold.
 */
export function chiSquarePValue(chiSq) {
  if (chiSq <= 0) return 1;
  // For 1 DOF: p-value = 2 * (1 - normalCDF(sqrt(chiSq)))
  const z = Math.sqrt(chiSq);
  // Rational approximation of the standard normal survival function
  const t = 1 / (1 + 0.2316419 * z);
  const d = 0.3989422804014327; // 1/sqrt(2*pi)
  const p = d * Math.exp(-z * z / 2) *
    (t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))));
  return 2 * p; // Two-tailed
}

/**
 * Run chi-square test comparing two variants.
 * @param {number} controlConv - Control conversions
 * @param {number} controlImp - Control impressions
 * @param {number} variantConv - Variant conversions
 * @param {number} variantImp - Variant impressions
 * @returns {{ chiSquare, pValue, significant, outperformancePct }}
 */
export function chiSquareTest(controlConv, controlImp, variantConv, variantImp) {
  if (!controlImp || !variantImp || controlImp <= 0 || variantImp <= 0) {
    return { chiSquare: 0, pValue: 1, significant: false, outperformancePct: 0 };
  }
  const totalConv = controlConv + variantConv;
  const totalImp = controlImp + variantImp;
  if (totalConv === 0) return { chiSquare: 0, pValue: 1, significant: false, outperformancePct: 0 };

  const rate = totalConv / totalImp;
  const expectedControl = rate * controlImp;
  const expectedVariant = rate * variantImp;

  const chiSq =
    Math.pow(controlConv - expectedControl, 2) / expectedControl +
    Math.pow(variantConv - expectedVariant, 2) / expectedVariant;

  const pValue = chiSquarePValue(chiSq);
  const controlRate = controlConv / controlImp;
  const variantRate = variantConv / variantImp;
  const outperformancePct = controlRate > 0
    ? ((variantRate - controlRate) / controlRate) * 100
    : variantRate > 0 ? 100 : 0;

  return {
    chiSquare: chiSq,
    pValue,
    significant: pValue < SIGNIFICANCE_THRESHOLDS.P_VALUE,
    outperformancePct,
  };
}

/**
 * Check if a test result shows a significant winner.
 */
export function hasSignificantWinner(testResult) {
  return (
    testResult.significant &&
    Math.abs(testResult.outperformancePct) >= SIGNIFICANCE_THRESHOLDS.MIN_OUTPERFORMANCE_PCT
  );
}
