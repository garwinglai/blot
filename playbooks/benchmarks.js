/**
 * Centralized market benchmarks — values that drift with market conditions.
 * Separated from rules (which rarely change) for faster quarterly review.
 *
 * REVIEW CADENCE: Quarterly (every 90 days). Update accessed dates when verified.
 *
 * Sources:
 * - WordStream 2025: CPC (traffic) + CPL (leads) averages across industries
 * - Triple Whale 2025: CPA + CPM + ROAS medians (~35k ecommerce brands)
 * - Cropink: Meta minimum budgets, CPA benchmarks
 * - Meta Business Help Center: learning phase thresholds (stable, not a benchmark)
 *
 * @see https://www.wordstream.com/blog/facebook-ads-benchmarks-2025
 * @see https://www.triplewhale.com/blog/facebook-ads-benchmarks
 * @see https://cropink.com/minimum-budget-for-facebook-ads
 */

export const BENCHMARKS = {
  lastReviewed: "2026-04-03",
  nextReviewDue: "2026-07-03",

  /** Average CPC in cents (~$0.80). WS25 traffic avg $0.70, blended ~$0.80. */
  DEFAULT_CPC_CENTS: 80,

  /** Average CPL in cents (~$27.66). WS25 cross-industry leads avg.
   *  Ranges widely: $3.16 (Restaurants) to $76.71 (Dental). */
  DEFAULT_CPL_CENTS: 2800,

  /** Typical CPA for purchases in cents (~$38). TW25 cross-industry median $38.17. */
  DEFAULT_PURCHASE_CPA_CENTS: 3800,

  /** CPM range for ecommerce in cents. TW25 median $13.48. */
  CPM_LOW_CENTS: 1000,
  CPM_HIGH_CENTS: 2200,

  /** Average CTR range for Meta feed ads. WS25 traffic 0.98%-2.76%. */
  CTR_LOW_PCT: 1.0,
  CTR_HIGH_PCT: 2.8,

  /** Average CPC range mentioned in education/strategy blocks. WS25 traffic. */
  CPC_RANGE_LOW_CENTS: 49,
  CPC_RANGE_HIGH_CENTS: 122,

  sources: [
    { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", accessed: "2026-04-03" },
    { name: "Triple Whale", url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks", accessed: "2026-04-03" },
    { name: "Cropink", url: "https://cropink.com/minimum-budget-for-facebook-ads", accessed: "2026-01-15" },
  ],
};

/**
 * Resolve effective benchmarks — uses industry-specific data when available,
 * falls back to hardcoded cross-industry averages.
 * @param {Object|null} industryBenchmarks - From business_profiles.industry_benchmarks
 * @returns {typeof BENCHMARKS}
 */
export function getEffectiveBenchmarks(industryBenchmarks) {
  if (!industryBenchmarks) return BENCHMARKS;
  return {
    ...BENCHMARKS,
    DEFAULT_CPC_CENTS: industryBenchmarks.cpc_cents || BENCHMARKS.DEFAULT_CPC_CENTS,
    DEFAULT_CPL_CENTS: industryBenchmarks.cpl_cents || BENCHMARKS.DEFAULT_CPL_CENTS,
    DEFAULT_PURCHASE_CPA_CENTS: industryBenchmarks.cpa_cents || BENCHMARKS.DEFAULT_PURCHASE_CPA_CENTS,
    CPM_LOW_CENTS: industryBenchmarks.cpm_low_cents || BENCHMARKS.CPM_LOW_CENTS,
    CPM_HIGH_CENTS: industryBenchmarks.cpm_high_cents || BENCHMARKS.CPM_HIGH_CENTS,
    CTR_PCT: industryBenchmarks.ctr_pct || BENCHMARKS.CTR_LOW_PCT,
    CONVERSION_RATE_PCT: industryBenchmarks.conversion_rate_pct || null,
    AVG_ROAS: industryBenchmarks.avg_roas || null,
    COMPETITIVENESS: industryBenchmarks.competitiveness || null,
  };
}
