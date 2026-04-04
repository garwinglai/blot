/**
 * Funnel benchmark playbook — per-industry funnel conversion rates.
 * Extends industryBenchmarks.js with funnel-step data for health scoring.
 *
 * Flag threshold: metric < 50% of industry benchmark = bottleneck.
 * Mid-funnel steps (ATC, checkout) use self-comparison (no absolute benchmarks).
 *
 * CTR and purchase_rate values are synced with industryBenchmarks.js (2026-04-03).
 *
 * Sources:
 * - WordStream 2025: Traffic CTR by industry
 * - Triple Whale 2025: Purchase CVR, CTR medians (~35k brands)
 * - Blend Commerce (2026): E-commerce funnel benchmarks
 * - Shopify (2025): Industry conversion rates
 *
 * Mid-funnel rates (LPV, ATC, checkout): no public per-industry source exists.
 * These are Blot internal estimates for relative scoring only.
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-04-03",
  nextReviewDue: "2026-07-03",
  sources: [
    { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", accessed: "2026-04-03" },
    { name: "Triple Whale", url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks", accessed: "2026-04-03" },
    { name: "Blend Commerce", url: "https://blendcommerce.com/blogs/shopify/average-conversion-rate", accessed: "2026-03-27" },
    { name: "Shopify", url: "https://www.shopify.com/blog/ecommerce-conversion-rate", accessed: "2026-03-27" },
  ],
  valuesToVerify: ["FUNNEL_BENCHMARKS"],
};

// Per-industry funnel rates (percentages). ctr_pct and purchase_rate_pct are top/bottom of funnel.
// Mid-funnel rates (lpv, atc, checkout) are directional — use self-comparison for scoring.
// CTR and purchase_rate_pct synced with industryBenchmarks.js conversion_rate_pct.
export const FUNNEL_BENCHMARKS = {
  "Automotive":              { ctr_pct: 1.5, lpv_rate_pct: 60, atc_rate_pct: 3.5, checkout_rate_pct: 1.8, purchase_rate_pct: 1.2 },
  "Food & Beverage":         { ctr_pct: 1.9, lpv_rate_pct: 65, atc_rate_pct: 5.0, checkout_rate_pct: 3.0, purchase_rate_pct: 2.0 },
  "Retail & E-commerce":     { ctr_pct: 1.8, lpv_rate_pct: 62, atc_rate_pct: 4.5, checkout_rate_pct: 2.5, purchase_rate_pct: 1.6 },
  "Health & Wellness":       { ctr_pct: 1.6, lpv_rate_pct: 58, atc_rate_pct: 4.0, checkout_rate_pct: 2.2, purchase_rate_pct: 1.5 },
  "Beauty & Personal Care":  { ctr_pct: 1.8, lpv_rate_pct: 64, atc_rate_pct: 5.2, checkout_rate_pct: 3.1, purchase_rate_pct: 2.1 },
  "Technology & SaaS":       { ctr_pct: 1.1, lpv_rate_pct: 55, atc_rate_pct: 2.5, checkout_rate_pct: 1.5, purchase_rate_pct: 1.0 },
  "Professional Services":   { ctr_pct: 1.2, lpv_rate_pct: 52, atc_rate_pct: 2.0, checkout_rate_pct: 1.2, purchase_rate_pct: 1.2 },
  "Home & Living":           { ctr_pct: 1.4, lpv_rate_pct: 60, atc_rate_pct: 4.2, checkout_rate_pct: 2.3, purchase_rate_pct: 1.7 },
  "Home Services":           { ctr_pct: 1.3, lpv_rate_pct: 55, atc_rate_pct: 2.5, checkout_rate_pct: 1.5, purchase_rate_pct: 1.0 },
  "Kids & Baby":             { ctr_pct: 1.8, lpv_rate_pct: 65, atc_rate_pct: 5.5, checkout_rate_pct: 3.2, purchase_rate_pct: 2.0 },
  "Legal Services":          { ctr_pct: 1.8, lpv_rate_pct: 50, atc_rate_pct: 1.8, checkout_rate_pct: 1.0, purchase_rate_pct: 0.7 },
  "Fashion & Apparel":       { ctr_pct: 1.3, lpv_rate_pct: 63, atc_rate_pct: 5.0, checkout_rate_pct: 2.8, purchase_rate_pct: 2.0 },
  "Travel & Hospitality":    { ctr_pct: 2.8, lpv_rate_pct: 58, atc_rate_pct: 3.5, checkout_rate_pct: 2.0, purchase_rate_pct: 1.4 },
  "Education":               { ctr_pct: 1.5, lpv_rate_pct: 56, atc_rate_pct: 3.0, checkout_rate_pct: 1.8, purchase_rate_pct: 1.3 },
  "Entertainment & Media":   { ctr_pct: 2.1, lpv_rate_pct: 60, atc_rate_pct: 3.8, checkout_rate_pct: 2.2, purchase_rate_pct: 1.6 },
  "Fitness & Sports":        { ctr_pct: 2.1, lpv_rate_pct: 60, atc_rate_pct: 4.5, checkout_rate_pct: 2.6, purchase_rate_pct: 1.9 },
  "Finance & Insurance":     { ctr_pct: 1.0, lpv_rate_pct: 48, atc_rate_pct: 2.0, checkout_rate_pct: 1.2, purchase_rate_pct: 0.8 },
  "Real Estate":             { ctr_pct: 1.7, lpv_rate_pct: 50, atc_rate_pct: 2.2, checkout_rate_pct: 1.3, purchase_rate_pct: 0.9 },
  "Nonprofit":               { ctr_pct: 2.1, lpv_rate_pct: 55, atc_rate_pct: 3.0, checkout_rate_pct: 2.0, purchase_rate_pct: 1.8 },
  "Pets & Animals":          { ctr_pct: 1.6, lpv_rate_pct: 68, atc_rate_pct: 6.0, checkout_rate_pct: 3.5, purchase_rate_pct: 2.4 },
  "Restaurants & Food Service": { ctr_pct: 1.7, lpv_rate_pct: 62, atc_rate_pct: 4.0, checkout_rate_pct: 2.5, purchase_rate_pct: 3.0 },
};

export function lookupFunnelBenchmarks(industryLabel) {
  if (!industryLabel) return null;
  return FUNNEL_BENCHMARKS[industryLabel] || null;
}

export function isBelowBenchmark(actual, benchmark, threshold = 0.5) {
  if (!benchmark || benchmark <= 0 || actual == null) return false;
  return actual < benchmark * threshold;
}
