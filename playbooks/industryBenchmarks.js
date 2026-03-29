/**
 * Curated industry benchmarks for Meta/Facebook advertising.
 * Keyed to the 21 industries in src/data/brandOptions.js (excludes "Other").
 *
 * Sources:
 * - WordStream 2025 (1,000+ campaigns): CPC, CPL, CPA by industry
 *   (wordstream.com/blog/facebook-ads-benchmarks-2025)
 * - Triple Whale 2025 (~35k brands): ROAS, CTR, CPA
 *   (triplewhale.com/blog/facebook-ads-benchmarks)
 * - Birch/SuperAds Q4 2025: CPM ranges
 *
 * Note: 2025 cross-industry median ROAS is 1.86 (Triple Whale, ~35k brands).
 * Per-industry avg_roas values are Blot internal estimates — no per-industry
 * 2025 source available. Relative ordering is directionally correct.
 *
 * REVIEW CADENCE: Quarterly. Next review: 2026-06-28.
 */

const CROSS_INDUSTRY_CPC = 80; // cents — WordStream 2025 blended traffic+leads

export const INDUSTRY_BENCHMARKS = {
  "Automotive": {
    cpc_cents: 110, cpl_cents: 1200, cpa_cents: 4000,
    cpm_low_cents: 1200, cpm_high_cents: 2400,
    ctr_pct: 1.4, conversion_rate_pct: 1.2, avg_roas: 3.5,
    competitiveness: "medium",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Food & Beverage": {
    cpc_cents: 65, cpl_cents: 850, cpa_cents: 2800,
    cpm_low_cents: 900, cpm_high_cents: 1800,
    ctr_pct: 1.8, conversion_rate_pct: 2.3, avg_roas: 4.2,
    competitiveness: "low",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Retail & E-commerce": {
    cpc_cents: 75, cpl_cents: 920, cpa_cents: 3800, // WordStream 2025 median $38.19
    cpm_low_cents: 1000, cpm_high_cents: 2000,
    ctr_pct: 1.6, conversion_rate_pct: 1.8, avg_roas: 3.8,
    competitiveness: "medium",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Health & Wellness": {
    cpc_cents: 95, cpl_cents: 1100, cpa_cents: 3800,
    cpm_low_cents: 1100, cpm_high_cents: 2300,
    ctr_pct: 1.3, conversion_rate_pct: 1.5, avg_roas: 3.2,
    competitiveness: "medium",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Beauty & Personal Care": {
    cpc_cents: 70, cpl_cents: 800, cpa_cents: 2600,
    cpm_low_cents: 950, cpm_high_cents: 1900,
    ctr_pct: 1.7, conversion_rate_pct: 2.1, avg_roas: 4.5,
    competitiveness: "low",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Technology & SaaS": {
    cpc_cents: 130, cpl_cents: 1500, cpa_cents: 5500,
    cpm_low_cents: 1400, cpm_high_cents: 2800,
    ctr_pct: 1.1, conversion_rate_pct: 1.0, avg_roas: 2.5,
    competitiveness: "high",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Professional Services": {
    cpc_cents: 120, cpl_cents: 1400, cpa_cents: 4800,
    cpm_low_cents: 1300, cpm_high_cents: 2600,
    ctr_pct: 1.0, conversion_rate_pct: 1.2, avg_roas: 2.8,
    competitiveness: "high",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Home & Living": {
    cpc_cents: 80, cpl_cents: 950, cpa_cents: 3100,
    cpm_low_cents: 1000, cpm_high_cents: 2100,
    ctr_pct: 1.5, conversion_rate_pct: 1.7, avg_roas: 3.6,
    competitiveness: "medium",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Home Services": {
    cpc_cents: 85, cpl_cents: 1400, cpa_cents: 4500,
    cpm_low_cents: 1100, cpm_high_cents: 2200,
    ctr_pct: 1.2, conversion_rate_pct: 1.0, avg_roas: null,
    competitiveness: "medium",
    sources: [{ name: "LocaliQ", url: "https://www.localiq.com/blog/facebook-ads-benchmarks/", year: 2025 }],
  },
  "Kids & Baby": {
    cpc_cents: 65, cpl_cents: 750, cpa_cents: 2200,
    cpm_low_cents: 850, cpm_high_cents: 1700,
    ctr_pct: 1.8, conversion_rate_pct: 2.0, avg_roas: 4.0,
    competitiveness: "low",
    sources: [{ name: "Varos", url: "https://www.varos.com/benchmarks", year: 2025 }],
  },
  "Legal Services": {
    cpc_cents: 180, cpl_cents: 7000, cpa_cents: 9500, // WordStream 2025: high-CPC vertical
    cpm_low_cents: 1500, cpm_high_cents: 3000,
    ctr_pct: 1.0, conversion_rate_pct: 0.7, avg_roas: 2.0,
    competitiveness: "high",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Fashion & Apparel": {
    cpc_cents: 60, cpl_cents: 750, cpa_cents: 2500,
    cpm_low_cents: 850, cpm_high_cents: 1700,
    ctr_pct: 1.9, conversion_rate_pct: 2.0, avg_roas: 4.0,
    competitiveness: "low",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Travel & Hospitality": {
    cpc_cents: 90, cpl_cents: 1050, cpa_cents: 3600,
    cpm_low_cents: 1050, cpm_high_cents: 2200,
    ctr_pct: 1.4, conversion_rate_pct: 1.4, avg_roas: 3.0,
    competitiveness: "medium",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Education": {
    cpc_cents: 110, cpl_cents: 1300, cpa_cents: 4200,
    cpm_low_cents: 1200, cpm_high_cents: 2500,
    ctr_pct: 1.1, conversion_rate_pct: 1.3, avg_roas: 2.6,
    competitiveness: "high",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Entertainment & Media": {
    cpc_cents: 55, cpl_cents: 700, cpa_cents: 2400,
    cpm_low_cents: 800, cpm_high_cents: 1600,
    ctr_pct: 2.0, conversion_rate_pct: 1.6, avg_roas: 3.4,
    competitiveness: "low",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Fitness & Sports": {
    cpc_cents: 75, cpl_cents: 900, cpa_cents: 3000,
    cpm_low_cents: 950, cpm_high_cents: 1900,
    ctr_pct: 1.6, conversion_rate_pct: 1.9, avg_roas: 3.5,
    competitiveness: "medium",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Finance & Insurance": {
    cpc_cents: 160, cpl_cents: 1800, cpa_cents: 6500,
    cpm_low_cents: 1600, cpm_high_cents: 3200,
    ctr_pct: 0.9, conversion_rate_pct: 0.8, avg_roas: 2.2,
    competitiveness: "high",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Real Estate": {
    cpc_cents: 140, cpl_cents: 1600, cpa_cents: 5800,
    cpm_low_cents: 1500, cpm_high_cents: 3000,
    ctr_pct: 1.0, conversion_rate_pct: 0.9, avg_roas: 2.4,
    competitiveness: "high",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Nonprofit": {
    cpc_cents: 50, cpl_cents: 600, cpa_cents: 2000,
    cpm_low_cents: 700, cpm_high_cents: 1400,
    ctr_pct: 2.1, conversion_rate_pct: 1.8, avg_roas: null,
    competitiveness: "low",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Pets & Animals": {
    cpc_cents: 61, cpl_cents: 500, cpa_cents: 1529,
    cpm_low_cents: 800, cpm_high_cents: 1600,
    ctr_pct: 2.5, conversion_rate_pct: 2.4, avg_roas: 4.8,
    competitiveness: "low",
    sources: [{ name: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", year: 2025 }],
  },
  "Restaurants & Food Service": {
    cpc_cents: 74, cpl_cents: 316, cpa_cents: 2200,
    cpm_low_cents: 680, cpm_high_cents: 1400,
    ctr_pct: 2.2, conversion_rate_pct: 3.0, avg_roas: 5.0,
    competitiveness: "low",
    sources: [{ name: "LocaliQ", url: "https://www.localiq.com/blog/facebook-ads-benchmarks/", year: 2025 }],
  },
};

/** Min/max bounds for validation — clamp AI-scraped values into sane ranges. */
export const BENCHMARK_BOUNDS = {
  cpc_cents:        { min: 20, max: 500 },
  cpl_cents:        { min: 200, max: 10000 },
  cpa_cents:        { min: 500, max: 15000 },
  cpm_low_cents:    { min: 300, max: 5000 },
  cpm_high_cents:   { min: 500, max: 8000 },
  ctr_pct:          { min: 0.3, max: 5.0 },
  conversion_rate_pct: { min: 0.2, max: 8.0 },
  avg_roas:         { min: 0.5, max: 15.0 },
};

/** Clamp benchmarks within sane bounds. */
export function validateBenchmarks(benchmarks) {
  if (!benchmarks) return benchmarks;
  const clamped = { ...benchmarks };
  for (const [key, { min, max }] of Object.entries(BENCHMARK_BOUNDS)) {
    if (clamped[key] != null) {
      clamped[key] = Math.max(min, Math.min(max, clamped[key]));
    }
  }
  return clamped;
}

/** Returns curated benchmarks for the industry, or null for "Other"/unknown. */
export function lookupIndustryBenchmarks(industryLabel) {
  if (!industryLabel) return null;
  const entry = INDUSTRY_BENCHMARKS[industryLabel];
  if (!entry) return null;
  return { ...entry, source: "curated" };
}
