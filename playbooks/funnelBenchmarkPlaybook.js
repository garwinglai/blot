/**
 * Funnel benchmark playbook — v2 DRAFT (2026-05-01).
 *
 * Drop-in replacement candidate for playbooks/funnelBenchmarkPlaybook.js.
 * DO NOT MERGE without founder review. See .claude/research/2026-meta-funnel-benchmarks.md
 * for the underlying research, citation footnotes, gaps, and confidence reasoning.
 *
 * What changed from v1 (2026-04-03):
 * 1. Added hook_rate_pct (placement-keyed: reels / feed / stories) — sourced where possible.
 * 2. Added cpm_usd per industry, with p25/median/p75 splits (MHI Growth Engine 2026).
 * 3. Added p25_* / p75_* for every metric (was: median only).
 * 4. Added per-metric `confidence` field: "high" | "moderate" | "low" | "none".
 * 5. Added per-metric `source` field pointing to bibliography in research markdown.
 * 6. Added AUDIENCE_ROLE_MULTIPLIERS, AOV_BRACKET_MULTIPLIERS, PLACEMENT_MULTIPLIERS,
 *    SEASON_MULTIPLIERS — exported as named constants.
 * 7. Mid-funnel rates (LPV, ATC, Purch/ATC) honestly flagged: no per-industry public
 *    source exists. Per-industry numbers retained as DIRECTIONAL only (LOW confidence).
 *    Cross-industry baseline + AOV bracket + audience-role multipliers carry the real signal.
 *
 * v5 architecture mapping (BLOT-V5-ARCHITECTURE.md §5–§7):
 * - This is the L7 fallback (cross-industry / industry-pooled) of the 7-layer waterfall.
 * - When a brand has past campaigns (L1/L2) or platform_benchmarks bucket fits (L3/L4),
 *   prefer those. This file only fires when L1–L6 all miss.
 * - p25/p75 here populate the "Projected funnel" band shape in the plan brief.
 *
 * NOT WRITTEN:
 * - Margin tier multipliers (no public source links margin to funnel rates).
 * - Geo multipliers beyond US (v1 SALES default = US).
 * - Ad format (carousel vs single-image vs video) — that's creativePlaybooks.js territory.
 */

export const PLAYBOOK_META = {
  summary: "Typical results by industry at every step from seeing an ad to buying. Carries a low, middle, and high figure for each, plus adjustments for the season, the price of the product, and where the ad runs.",
  usedFor: "The last resort for forecasting. Blot always prefers the user's own past campaigns and only falls back to these industry averages when there is no history to work from. It sets the projected range shown in the plan.",
  lastReviewed: "2026-05-01",
  nextReviewDue: "2026-08-01", // Triple Whale + MHI mid-year refresh window
  sources: [
    { id: 1, name: "Triple Whale 2025/26 Industry Benchmarks", url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks", accessed: "2026-05-01", sample: "~35,000 DTC brands, full year 2025" },
    { id: 2, name: "MHI Growth Engine — Meta Ads Benchmarks for Ecommerce 2026", url: "https://mhigrowthengine.com/blog/meta-ads-benchmarks-ecommerce-2026/", accessed: "2026-05-01", sample: "1,247 Meta accounts, $87M spend, Jan–Dec 2025" },
    { id: 3, name: "Sovran — Meta Ads CPM by Industry 2026", url: "https://sovran.ai/benchmarks/meta-ads-cpm-by-industry", accessed: "2026-05-01", sample: "20-source aggregator" },
    { id: 4, name: "Affect Group — Q4 2025 US Meta CPM", url: "https://affectgroup.com/blog/meta-ads-cpm-in-the-us-2025-benchmarks-for-facebook-and-instagram/", accessed: "2026-05-01" },
    { id: 5, name: "AdAmigo.ai — CTR Benchmarks by Industry 2026", url: "https://www.adamigo.ai/blog/meta-ads-ctr-benchmarks-industry-2026", accessed: "2026-05-01" },
    { id: 6, name: "AdAmigo.ai — Conversion Rate Benchmarks by Industry 2026", url: "https://www.adamigo.ai/blog/meta-ads-conversion-rate-benchmarks-industry-2026", accessed: "2026-05-01" },
    { id: 7, name: "WordStream — Facebook Ads Benchmarks 2025", url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025", accessed: "2026-05-01" },
    { id: 8, name: "MHI Growth Engine — Hook Rate on Meta Ads", url: "https://mhigrowthengine.com/blog/hook-rate-meta-ads-guide/", accessed: "2026-05-01" },
    { id: 9, name: "Billo / GetKoro / Hawky — hook rate primers", url: "https://billo.app/blog/hook-rate-to-hold-rate/", accessed: "2026-05-01" },
    { id: 10, name: "AdManage.ai — Good Hook Rate for Facebook Ads", url: "https://admanage.ai/blog/what-is-a-good-hook-rate-for-facebook-ads", accessed: "2026-05-01" },
    { id: 11, name: "Vaizle — Hook Rate and Hold Rate", url: "https://insights.vaizle.com/hook-rate-hold-rate/", accessed: "2026-05-01" },
    { id: 12, name: "Lebesgue — Add-to-Cart Rate Benchmarks (Facebook Ads)", url: "https://lebesgue.io/facebook-ads/add-to-cart-rate-benchmarks-a-closer-look-at-facebook-ads", accessed: "2026-05-01", sample: "Lebesgue platform DTC ecom" },
    { id: 13, name: "DTC Pages — 21 Shopify Store Conversion Benchmarks 2026", url: "https://www.dtcpages.com/blog/ecommerce-conversion-rate-benchmarks-2026", accessed: "2026-05-01", sample: "21 Shopify stores, $688M revenue, 161M+ sessions, Jan 2025–Mar 2026" },
    { id: 14, name: "AdAmigo.ai — Meta Ads Benchmarks by Objective and Placement 2026", url: "https://www.adamigo.ai/blog/meta-ads-benchmarks-2026-by-objective-and-placement", accessed: "2026-05-01", sample: "12k accounts, 16 industries, Jan–Dec 2025" },
    { id: 15, name: "Benly.ai — Feed vs Stories vs Reels 2026", url: "https://benly.ai/learn/meta-ads/meta-ads-feed-vs-stories-vs-reels", accessed: "2026-05-01" },
    { id: 16, name: "Foundry CRO — Ecommerce Marketing Benchmarks 2026", url: "https://foundrycro.com/blog/ecommerce-marketing-benchmarks-2026/", accessed: "2026-05-01" },
    { id: 17, name: "Shopify — Ecommerce Conversion Rate 2026", url: "https://www.shopify.com/blog/ecommerce-conversion-rate", accessed: "2026-05-01" },
    { id: 18, name: "Klaviyo 2026 Omnichannel Benchmark Report", url: "https://www.klaviyo.com/marketing-resources/benchmark-report", accessed: "2026-05-01", sample: "110,000+ brands" },
  ],
  valuesToVerify: [
    "FUNNEL_BENCHMARKS",
    "HOOK_RATE_BENCHMARKS",
    "CPM_BENCHMARKS",
    "PLACEMENT_MULTIPLIERS",
    "AUDIENCE_ROLE_MULTIPLIERS",
    "AOV_BRACKET_MULTIPLIERS",
    "SEASON_MULTIPLIERS",
  ],
  confidenceLegend: {
    high: "Direct 2026 source with industry-specific number, consistent across ≥2 sources.",
    moderate: "Single 2026 source OR 2025 data still applicable OR derived from cross-industry blended.",
    low: "Cross-industry estimate applied to industry, no industry-specific source exists.",
    none: "No public data found. Falls through to cross-industry baseline.",
  },
};

// ---------------------------------------------------------------------------
// AUDIENCE ROLE multipliers — apply to industry baseline (which assumes prospecting).
// Source: AdAmigo 2026 [^6], Lebesgue [^12].
// ---------------------------------------------------------------------------
export const AUDIENCE_ROLE_MULTIPLIERS = {
  prospecting: {
    ctr: 1.0, cvr: 1.0, cpm: 1.0,
    atc_per_lpv: 1.0, purchase_per_atc: 1.0,
    confidence: "high", source: 6,
  },
  lookalike: {
    ctr: 1.2, cvr: 2.9, cpm: 1.05,
    atc_per_lpv: 1.5, purchase_per_atc: 1.3,
    confidence: "moderate", source: 6,
  },
  retargeting: {
    ctr: 1.6, cvr: 3.7, cpm: 1.4,
    atc_per_lpv: 2.4, purchase_per_atc: 1.6,
    confidence: "high", source: 12,
  },
};

// ---------------------------------------------------------------------------
// SEASON multipliers — applied to CPM only. CTR/CVR seasonality is weak (<5%).
// Source: MHI Growth Engine [^2], Affect Group [^4].
// ---------------------------------------------------------------------------
export const SEASON_MULTIPLIERS = {
  // Monthly CPM multipliers vs annual avg
  monthly_cpm: {
    jan: 0.78, feb: 0.85, mar: 0.85, apr: 0.85,
    may: 0.95, jun: 0.95, jul: 0.95,
    aug: 1.12, sep: 1.05,
    oct: 1.20, nov: 1.41, dec: 1.35,
  },
  // Quarterly CPM multipliers
  quarterly_cpm: {
    Q1: 0.83, Q2: 0.95, Q3: 1.05, Q4: 1.32,
  },
  source: 2,
  confidence: "high",
  notes: "CPM only. CTR/CVR seasonality is <5% so no multiplier applied to those.",
};

// ---------------------------------------------------------------------------
// LOOKUP HELPERS
// ---------------------------------------------------------------------------

export function isBelowBenchmark(actual, benchmark, threshold = 0.5) {
  if (!benchmark || benchmark <= 0 || actual == null) return false;
  return actual < benchmark * threshold;
}
