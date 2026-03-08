/**
 * Centralized market benchmarks — values that drift with market conditions.
 * Separated from rules (which rarely change) for faster quarterly review.
 *
 * REVIEW CADENCE: Quarterly (every 90 days). Update accessed dates when verified.
 *
 * Sources:
 * - Birch (WordStream): CPC/CPL/CPA averages across industries
 * - SuperAds/Affect: CPM ranges for ecommerce
 * - Cropink: Meta minimum budgets, CPA benchmarks
 * - Meta Business Help Center: learning phase thresholds (stable, not a benchmark)
 *
 * @see https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks
 * @see https://cropink.com/minimum-budget-for-facebook-ads
 */

export const BENCHMARKS = {
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",

  /** Average CPC in cents (~$0.85). Birch Dec 2025. */
  DEFAULT_CPC_CENTS: 85,

  /** Average CPL in cents (~$10.22). Conservative for Lead Ad forms.
   *  Full-industry average is higher (~$20-28). Birch/Cropink Jan 2026. */
  DEFAULT_CPL_CENTS: 1022,

  /** Typical CPA for purchases in cents (~$35). Cropink/Birch 2025-2026. */
  DEFAULT_PURCHASE_CPA_CENTS: 3500,

  /** CPM range for ecommerce in cents. SuperAds/Affect Q4 2025. */
  CPM_LOW_CENTS: 1100,
  CPM_HIGH_CENTS: 2200,

  /** Average CTR range for Meta feed ads. Birch 2025. */
  CTR_LOW_PCT: 1.0,
  CTR_HIGH_PCT: 2.0,

  /** Average CPC range mentioned in education/strategy blocks. Birch 2025. */
  CPC_RANGE_LOW_CENTS: 70,
  CPC_RANGE_HIGH_CENTS: 101,

  sources: [
    { name: "Birch (WordStream)", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", accessed: "2025-12-15" },
    { name: "Cropink", url: "https://cropink.com/minimum-budget-for-facebook-ads", accessed: "2026-01-15" },
    { name: "SuperAds/Affect", url: "https://superads.com/blog/facebook-ads-benchmarks", accessed: "2025-10-01" },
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
