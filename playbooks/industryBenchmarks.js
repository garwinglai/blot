/**
 * Curated industry benchmarks for Meta/Facebook advertising.
 * Keyed to the 21 industries in src/data/brandOptions.js (excludes "Other").
 *
 * Sources (2025-2026):
 * - WordStream 2025 (WS25): ~1,000 campaigns, traffic CPC + leads CPL + CTR
 *   https://www.wordstream.com/blog/facebook-ads-benchmarks-2025
 * - Triple Whale 2025 (TW25): ~35k DTC brands, purchase CPA + CVR + CTR + ROAS + CPM
 *   https://www.triplewhale.com/blog/facebook-ads-benchmarks
 * - SuperAds 2025 (SA25): $3B ad spend, CPC + CPP by vertical
 *   https://www.superads.ai/facebook-ads-costs/cost-per-purchase
 * - AdAmigo 2026 (AM26): Meta Ads ROAS + CPL by industry
 *   https://www.adamigo.ai/blog/meta-ads-roas-benchmarks-by-industry-2026
 * - Lebesgue 2026 (LB26): Live CAC + CTR + CPM by category
 *   https://lebesgue.io/facebook-ads/facebook-benchmarks-by-industry-ctr-cpm-cr-and-cac
 * - PxlPeak 2026 (PP26): CPA ranges by vertical
 *   https://pxlpeak.com/blog/meta-ads/meta-ads-cost-guide
 *
 * Key metrics (TW25 cross-industry medians):
 *   CPA: $38.17 | CVR: 1.57% | CTR: 2.19% | CPM: $13.48 | ROAS: 1.93
 *
 * Values marked (*) are Blot estimates — no authoritative 2025-2026 per-industry
 * source was found. These should be verified when data becomes available.
 *
 * REVIEW CADENCE: Quarterly. Next review: 2026-07-03.
 */

const CROSS_INDUSTRY_CPC = 80; // cents — WS25 traffic avg $0.70, blended with leads ~$0.80

/**
 * The CTR + CVR values stored in this file come from Triple Whale / WordStream
 * / Lebesgue / etc., which mostly publish "Meta default CTR" — i.e. CTR (all
 * clicks) including post reactions, profile clicks, image enlargements, etc.
 * Blot's past-data side uses LINK CTR (`inline_link_clicks / impressions`)
 * because that's what advertisers actually plan around and what Meta Ads
 * Manager surfaces in the "CTR (link click-through rate)" column.
 *
 * To keep apples-to-apples, we scale the industry CTR down and CVR up at
 * lookup time so both sides of the comparison are in link-click basis:
 *
 *   linkCTR = allCTR × LINK_RATIO       (~50% of all-CTR is link)
 *   linkCVR = allCVR / LINK_RATIO       (= conversions / linkClicks)
 *
 * Reciprocal scaling means the funnel CPA (CPM ÷ (CTR × CVR)) is unchanged;
 * this is purely a unit re-expression for display and past-vs-industry
 * comparison. Source data stays as-collected so the next quarterly review
 * can re-source link-CTR-specific benchmarks and remove this scaling.
 */
const INDUSTRY_CTR_LINK_RATIO = 0.5;

export const INDUSTRY_BENCHMARKS = {
  "Automotive": {
    cpc_cents: 80, cpl_cents: 1200, cpa_cents: 4100,
    cpm_low_cents: 1000, cpm_high_cents: 2000,
    ctr_pct: 1.5, conversion_rate_pct: 1.2, avg_roas: 2.5,
    competitiveness: "medium",
    cpe_cents: 12, cpm_awareness_cents: 750, cpi_cents: null,
    // CPC: WS25 traffic $0.79-$0.81. CPA: TW25 improved -6% YoY from ~$43.84. ROAS: TW25 2.54.
    // CPL: Blot estimate*. CVR: Blot estimate*.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
      { name: "Triple Whale", url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks", year: 2025 },
    ],
  },
  "Food & Beverage": {
    cpc_cents: 68, cpl_cents: 850, cpa_cents: 2000,
    cpm_low_cents: 900, cpm_high_cents: 1800,
    ctr_pct: 1.9, conversion_rate_pct: 2.0, avg_roas: 1.6,
    competitiveness: "low",
    cpe_cents: 5, cpm_awareness_cents: 675, cpi_cents: null,
    // CPC: WS25 Restaurants $0.72; DTC food slightly lower. CTR: TW25 1.85%. CVR: TW25 2.02%.
    // CPA: LB26 Food & Drink CAC $20.47. ROAS: TW25 1.56.
    // CPL: Blot estimate*.
    sources: [
      { name: "Triple Whale", url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks", year: 2025 },
      { name: "Lebesgue", url: "https://lebesgue.io/facebook-ads/facebook-benchmarks-by-industry-ctr-cpm-cr-and-cac", year: 2026 },
    ],
  },
  "Retail & E-commerce": {
    cpc_cents: 80, cpl_cents: 920, cpa_cents: 3800,
    cpm_low_cents: 1000, cpm_high_cents: 2000,
    ctr_pct: 1.8, conversion_rate_pct: 1.6, avg_roas: 1.9,
    competitiveness: "medium",
    cpe_cents: 8, cpm_awareness_cents: 750, cpi_cents: null,
    // CPC: SA25 Retail $0.86, WS25 avg $0.70; blended. CPA: TW25 all-industry median $38.17.
    // CVR: TW25 median 1.57%. ROAS: TW25 median 1.93.
    // CPL: Blot estimate*.
    sources: [
      { name: "Triple Whale", url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks", year: 2025 },
      { name: "SuperAds", url: "https://www.superads.ai/facebook-ads-costs/cpc-cost-per-click/retail", year: 2025 },
    ],
  },
  "Health & Wellness": {
    cpc_cents: 80, cpl_cents: 5300, cpa_cents: 3900,
    cpm_low_cents: 1100, cpm_high_cents: 2300,
    ctr_pct: 1.6, conversion_rate_pct: 1.5, avg_roas: 1.9,
    competitiveness: "medium",
    cpe_cents: 10, cpm_awareness_cents: 825, cpi_cents: null,
    // CPC: WS25 Health & Fitness traffic $0.80. CPL: WS25 Health & Fitness leads $52.98.
    // CPA: TW25 Health & Wellness $38.55. CTR: WS25 1.63%.
    // CVR: Blot estimate*. ROAS: Blot estimate (near TW25 median)*.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
      { name: "Triple Whale", url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks", year: 2025 },
    ],
  },
  "Beauty & Personal Care": {
    cpc_cents: 74, cpl_cents: 5100, cpa_cents: 3400,
    cpm_low_cents: 950, cpm_high_cents: 1900,
    ctr_pct: 1.8, conversion_rate_pct: 2.1, avg_roas: 1.6,
    competitiveness: "low",
    cpe_cents: 6, cpm_awareness_cents: 713, cpi_cents: null,
    // CPC: WS25 traffic $0.74. CPL: WS25 leads $51.42. CPA: LB26 Beauty CAC $34.29.
    // CTR: WS25 1.81%. ROAS: AM26 Beauty 1.57.
    // CVR: Blot estimate*.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
      { name: "AdAmigo", url: "https://www.adamigo.ai/blog/meta-ads-roas-benchmarks-by-industry-2026", year: 2026 },
    ],
  },
  "Technology & SaaS": {
    cpc_cents: 130, cpl_cents: 6300, cpa_cents: 5500,
    cpm_low_cents: 1400, cpm_high_cents: 2800,
    ctr_pct: 1.1, conversion_rate_pct: 1.0, avg_roas: 1.6,
    competitiveness: "high",
    cpe_cents: 25, cpm_awareness_cents: 1050, cpi_cents: 350,
    // CPC: SA25 SaaS $1.69; conservative $1.30 for SMB SaaS. CPL: AM26 B2B SaaS $63.40.
    // CPA: No 2025 source; carried from WS17 $55.21*. ROAS: AM26 B2B SaaS 1.60.
    // CTR: Blot estimate*. CVR: Blot estimate*.
    sources: [
      { name: "SuperAds", url: "https://www.superads.ai/facebook-ads-costs/cpc-cost-per-click/saas-cloud-platforms", year: 2025 },
      { name: "AdAmigo", url: "https://www.adamigo.ai/blog/meta-ads-cost-per-lead-benchmarks-industry-2026", year: 2026 },
    ],
  },
  "Professional Services": {
    cpc_cents: 88, cpl_cents: 3100, cpa_cents: 4800,
    cpm_low_cents: 1300, cpm_high_cents: 2600,
    ctr_pct: 1.2, conversion_rate_pct: 1.2, avg_roas: null,
    competitiveness: "high",
    cpe_cents: 20, cpm_awareness_cents: 975, cpi_cents: null,
    // CPC: WS25 $0.75 Business / $1.00 Personal; blended. CPL: WS25 Personal Services $30.57.
    // CPA: Blot estimate*. CTR: WS25 Business Services 1.38%; conservative 1.2.
    // ROAS: null (service business). CVR: Blot estimate*.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
    ],
  },
  "Home & Living": {
    cpc_cents: 85, cpl_cents: 4000, cpa_cents: 3800,
    cpm_low_cents: 1000, cpm_high_cents: 2100,
    ctr_pct: 1.4, conversion_rate_pct: 1.7, avg_roas: 2.2,
    competitiveness: "medium",
    cpe_cents: 10, cpm_awareness_cents: 750, cpi_cents: null,
    // CPC: WS25 Furniture $0.85. CPL: WS25 Furniture $40.04. CPA: TW25 median ~$38; PP26 $30-70.
    // CTR: WS25 Furniture 1.39%. ROAS: TW25 Home & Garden 2.18.
    // CVR: Blot estimate*.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
      { name: "Triple Whale", url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks", year: 2025 },
    ],
  },
  "Home Services": {
    cpc_cents: 99, cpl_cents: 4100, cpa_cents: 4500,
    cpm_low_cents: 1100, cpm_high_cents: 2200,
    ctr_pct: 1.3, conversion_rate_pct: 1.0, avg_roas: null,
    competitiveness: "medium",
    cpe_cents: 15, cpm_awareness_cents: 825, cpi_cents: null,
    // CPC: WS25 Home & Home Improvement $0.99. CPL: WS25 $41.26.
    // CPA: WS17 Home Improvement $44.66*. CTR: WS25 1.28%.
    // ROAS: null (service business). CVR: Blot estimate*.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
    ],
  },
  "Kids & Baby": {
    cpc_cents: 65, cpl_cents: 750, cpa_cents: 3000,
    cpm_low_cents: 850, cpm_high_cents: 1700,
    ctr_pct: 1.8, conversion_rate_pct: 2.0, avg_roas: 3.5,
    competitiveness: "low",
    cpe_cents: 5, cpm_awareness_cents: 638, cpi_cents: null,
    // CPA: TW25 Baby $30.04. ROAS: AM26 Baby Products 4.39x; conservative 3.5.
    // CPC, CPL, CTR, CVR: Blot estimates* — no per-industry 2025 source found.
    sources: [
      { name: "Triple Whale", url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks", year: 2025 },
      { name: "AdAmigo", url: "https://www.adamigo.ai/blog/meta-ads-roas-benchmarks-by-industry-2026", year: 2026 },
    ],
  },
  "Legal Services": {
    cpc_cents: 86, cpl_cents: 1800, cpa_cents: 2900,
    cpm_low_cents: 1500, cpm_high_cents: 3000,
    ctr_pct: 1.8, conversion_rate_pct: 0.7, avg_roas: null,
    competitiveness: "high",
    cpe_cents: 25, cpm_awareness_cents: 1125, cpi_cents: null,
    // CPC: WS25 traffic $0.86 (leads $4.10 — much higher). CPL: WS25 $18.17.
    // CPA: WS17 $28.70* (legal rarely runs purchase campaigns). CTR: WS25 1.76%.
    // ROAS: null (lead-gen business). CVR: Blot estimate*.
    // NOTE: WS24 CPL was $104.58; WS25 dropped to $18.17 — methodology change or sample shift.
    // AdAmigo 2026 reports $72.40 CPL. WS25 figure used as primary; may understate real CPL.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
    ],
  },
  "Fashion & Apparel": {
    cpc_cents: 86, cpl_cents: 750, cpa_cents: 3000,
    cpm_low_cents: 850, cpm_high_cents: 1700,
    ctr_pct: 1.3, conversion_rate_pct: 2.0, avg_roas: 2.0,
    competitiveness: "low",
    cpe_cents: 6, cpm_awareness_cents: 638, cpi_cents: null,
    // CPC: WS25 $0.86. CPA: TW25 Lifestyle & Boutique $29.99. CTR: WS25 1.29%.
    // CPL: Blot estimate*. CVR: Blot estimate*. ROAS: Blot estimate (near TW25 median)*.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
      { name: "Triple Whale", url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks", year: 2025 },
    ],
  },
  "Travel & Hospitality": {
    cpc_cents: 51, cpl_cents: 1050, cpa_cents: 4800,
    cpm_low_cents: 1050, cpm_high_cents: 2200,
    ctr_pct: 2.8, conversion_rate_pct: 1.4, avg_roas: 2.3,
    competitiveness: "medium",
    cpe_cents: 4, cpm_awareness_cents: 788, cpi_cents: null,
    // CPC: WS25 Travel $0.51. CTR: WS25 Travel 2.76%. CPA: TW25 Travel Accessories $48.37.
    // ROAS: TW25 Travel Accessories 2.25.
    // CPL: Blot estimate*. CVR: Blot estimate*.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
      { name: "Triple Whale", url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks", year: 2025 },
    ],
  },
  "Education": {
    cpc_cents: 86, cpl_cents: 2800, cpa_cents: 4200,
    cpm_low_cents: 1200, cpm_high_cents: 2500,
    ctr_pct: 1.5, conversion_rate_pct: 1.3, avg_roas: 2.0,
    competitiveness: "high",
    cpe_cents: 12, cpm_awareness_cents: 900, cpi_cents: 300,
    // CPC: WS25 $0.86. CPL: WS25 $28.22. CTR: WS25 1.45%.
    // CPA: Blot estimate*. CVR: Blot estimate*. ROAS: Blot estimate*.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
    ],
  },
  "Entertainment & Media": {
    cpc_cents: 49, cpl_cents: 1800, cpa_cents: 1800,
    cpm_low_cents: 800, cpm_high_cents: 1600,
    ctr_pct: 2.1, conversion_rate_pct: 1.6, avg_roas: 1.2,
    competitiveness: "low",
    cpe_cents: 3, cpm_awareness_cents: 600, cpi_cents: 200,
    // CPC: WS25 Arts & Entertainment $0.49. CPL: WS25 $18.17. CPA: SA25 Media CPP $18.23.
    // CTR: WS25 2.10%. ROAS: TW25 Media & Publishing 1.17.
    // CVR: Blot estimate*.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
      { name: "SuperAds", url: "https://www.superads.ai/facebook-ads-costs/cost-per-purchase", year: 2025 },
    ],
  },
  "Fitness & Sports": {
    cpc_cents: 60, cpl_cents: 1900, cpa_cents: 3000,
    cpm_low_cents: 950, cpm_high_cents: 1900,
    ctr_pct: 2.1, conversion_rate_pct: 1.9, avg_roas: 2.3,
    competitiveness: "medium",
    cpe_cents: 5, cpm_awareness_cents: 713, cpi_cents: 250,
    // CPC: WS25 Sports $0.41 / Health & Fitness $0.80; blended ~$0.60.
    // CPL: WS25 Sports & Recreation $19.30. CPA: PP26 Fitness $15-45 midpoint.
    // CTR: WS25 Sports 2.60%; conservative 2.1. ROAS: TW25 Sports & Outdoors 2.28.
    // CVR: Blot estimate*.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
      { name: "Triple Whale", url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks", year: 2025 },
    ],
  },
  "Finance & Insurance": {
    cpc_cents: 122, cpl_cents: 3800, cpa_cents: 4100,
    cpm_low_cents: 1600, cpm_high_cents: 3200,
    ctr_pct: 1.0, conversion_rate_pct: 0.8, avg_roas: 2.5,
    competitiveness: "high",
    cpe_cents: 28, cpm_awareness_cents: 1200, cpi_cents: 500,
    // CPC: WS25 traffic $1.22 (highest traffic CPC). CPA: WS17 $41.43; WS19 $41.28.
    // CPL: WS24 $38.09 (no WS25 data). CTR: WS25 0.98%. ROAS: AM26 Finance 3.50; conservative 2.5.
    // CVR: Blot estimate*.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
      { name: "AdAmigo", url: "https://www.adamigo.ai/blog/meta-ads-roas-benchmarks-by-industry-2026", year: 2026 },
    ],
  },
  "Real Estate": {
    cpc_cents: 91, cpl_cents: 1700, cpa_cents: 4500,
    cpm_low_cents: 1500, cpm_high_cents: 3000,
    ctr_pct: 1.7, conversion_rate_pct: 0.9, avg_roas: null,
    competitiveness: "high",
    cpe_cents: 18, cpm_awareness_cents: 1125, cpi_cents: null,
    // CPC: WS25 traffic $0.91. CPL: WS25 leads $16.61. CPA: Two Minute Reports median $45*.
    // CTR: WS25 1.68%. ROAS: null (typically lead-gen).
    // CVR: Blot estimate*.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
    ],
  },
  "Nonprofit": {
    cpc_cents: 42, cpl_cents: 600, cpa_cents: 2800,
    cpm_low_cents: 700, cpm_high_cents: 1400,
    ctr_pct: 2.1, conversion_rate_pct: 1.8, avg_roas: null,
    competitiveness: "low",
    cpe_cents: 4, cpm_awareness_cents: 525, cpi_cents: null,
    // CPC: SA25 Nonprofit median $0.39. CPA: SA25 Nonprofit CPP $28.18.
    // ROAS: null (nonprofit). CPL, CTR, CVR: Blot estimates*.
    sources: [
      { name: "SuperAds", url: "https://www.superads.ai/facebook-ads-costs/cost-per-purchase/nonprofit", year: 2025 },
    ],
  },
  "Pets & Animals": {
    cpc_cents: 78, cpl_cents: 500, cpa_cents: 2000,
    cpm_low_cents: 800, cpm_high_cents: 1600,
    ctr_pct: 1.6, conversion_rate_pct: 2.4, avg_roas: 1.6,
    competitiveness: "low",
    cpe_cents: 4, cpm_awareness_cents: 600, cpi_cents: null,
    // CPC: WS25 Animals & Pets $0.78 (up 39% YoY). ROAS: TW25 Pets 1.58.
    // CPA: WS19 $15.29 adjusted for inflation*; TW25 improved -5.57% YoY.
    // CTR: WS25 1.64%. CPL, CVR: Blot estimates*.
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
      { name: "Triple Whale", url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks", year: 2025 },
    ],
  },
  "Restaurants & Food Service": {
    cpc_cents: 72, cpl_cents: 316, cpa_cents: 2200,
    cpm_low_cents: 680, cpm_high_cents: 1400,
    ctr_pct: 1.7, conversion_rate_pct: 3.0, avg_roas: null,
    competitiveness: "low",
    cpe_cents: 4, cpm_awareness_cents: 510, cpi_cents: null,
    // CPC: WS25 Restaurants & Food $0.72. CPL: WS25 $3.16 (exact match).
    // CTR: WS25 1.67%. CPA: PP26 Restaurants $8-25 range*. ROAS: null (local business).
    // CVR: Blot estimate* (restaurants have high impulse/order rates).
    sources: [
      { name: "WordStream", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", year: 2025 },
    ],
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
  cpe_cents:            { min: 1, max: 100 },
  cpm_awareness_cents:  { min: 200, max: 4000 },
  cpi_cents:            { min: 50, max: 1500 },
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

import { getBenchmarksKey } from "./industriesMeta";
import {
  lookupBenchmarkValues as lookupObjectiveValues,
  lookupBenchmarkRaw as lookupObjectiveRaw,
  describeBenchmarkSource as describeObjectiveSource,
} from "./industryObjectiveBenchmarks";

/** Returns curated benchmarks for the industry, or null if no Wave 1 data.
 *  Resolves via industriesMeta.benchmarksKey so strategically-split labels
 *  (e.g. "Fitness Studios & Gyms" → "Fitness & Sports") still hit benchmarks,
 *  and Wave 2 regulated industries (political, gambling) correctly return null.
 *  Falls back to a direct label match so unmapped legacy labels still work. */
export function lookupIndustryBenchmarks(industryLabel) {
  if (!industryLabel) return null;
  const benchmarksKey = getBenchmarksKey(industryLabel) ?? industryLabel;
  if (!benchmarksKey) return null;
  const entry = INDUSTRY_BENCHMARKS[benchmarksKey];
  if (!entry) return null;
  // Scale CTR + CVR to link-click basis so they line up with our past-data
  // side (which uses inline_link_clicks). See INDUSTRY_CTR_LINK_RATIO doc.
  return {
    ...entry,
    ctr_pct: entry.ctr_pct != null
      ? Math.round(entry.ctr_pct * INDUSTRY_CTR_LINK_RATIO * 100) / 100
      : null,
    conversion_rate_pct: entry.conversion_rate_pct != null
      ? Math.round((entry.conversion_rate_pct / INDUSTRY_CTR_LINK_RATIO) * 100) / 100
      : null,
    source: "curated",
  };
}

/**
 * Objective-aware lookup. Pass both the industry label AND the campaign
 * objective (Conversions / Lead Generation / Traffic / Awareness /
 * Engagement / App Promotion — display labels OR raw OUTCOME_X work).
 *
 * Returns a flat object with the metrics that ARE published for that
 * (industry, objective) pair from real 2025/2026 sources. Cells that
 * weren't in any source return null — callers must hide those bars
 * rather than guess.
 *
 * Backwards compat: existing `lookupIndustryBenchmarks(industry)` still
 * works for the legacy pooled shape. New code should prefer this.
 */
export function lookupBenchmark(industryLabel, objective) {
  if (!industryLabel || !objective) return null;
  const benchmarksKey = getBenchmarksKey(industryLabel) ?? industryLabel;
  const raw = lookupObjectiveValues(benchmarksKey, objective);
  if (!raw) return null;
  // Scale CTR + CVR to link-click basis so they line up with the past-data
  // side. Same scaling as lookupIndustryBenchmarks — applied here so the
  // L5 cascade path (industry × objective) also returns link-basis values.
  // Source data stays as-collected (mostly all-CTR per file header); next
  // quarterly review can re-source link-CTR specific benchmarks and remove.
  return {
    ...raw,
    ctr_pct: raw.ctr_pct != null
      ? Math.round(raw.ctr_pct * INDUSTRY_CTR_LINK_RATIO * 100) / 100
      : null,
    cvr_pct: raw.cvr_pct != null
      ? Math.round((raw.cvr_pct / INDUSTRY_CTR_LINK_RATIO) * 100) / 100
      : null,
    conversion_rate_pct: raw.conversion_rate_pct != null
      ? Math.round((raw.conversion_rate_pct / INDUSTRY_CTR_LINK_RATIO) * 100) / 100
      : null,
  };
}

/** Same as lookupBenchmark but returns raw cells with source metadata. */
export function lookupBenchmarkWithSources(industryLabel, objective) {
  if (!industryLabel || !objective) return null;
  const benchmarksKey = getBenchmarksKey(industryLabel) ?? industryLabel;
  return lookupObjectiveRaw(benchmarksKey, objective);
}

export function describeBenchmarkSource(industryLabel, objective, metricKey) {
  if (!industryLabel || !objective || !metricKey) return null;
  const benchmarksKey = getBenchmarksKey(industryLabel) ?? industryLabel;
  return describeObjectiveSource(benchmarksKey, objective, metricKey);
}
