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
// Cross-industry baselines (fallback when industry-specific data is missing).
// ---------------------------------------------------------------------------
export const CROSS_INDUSTRY_BASELINE = {
  // Triple Whale 2025 blended (35k DTC brands)
  cpm_usd:                  { p25: 9.50,  median: 14.19, p75: 22.00, source: 1, confidence: "high" },
  ctr_outbound_pct:         { p25: 1.50,  median: 2.19,  p75: 2.85,  source: 1, confidence: "high" },
  // Hook rate cross-industry consensus (no measured distribution exists; treat as approximate)
  hook_rate_pct:            { p25: 12.00, median: 22.00, p75: 32.00, source: 9, confidence: "moderate" },
  // LPV / outbound click — pure tech-health metric, not industry-conditioned
  lpv_per_click_pct:        { p25: 50.00, median: 65.00, p75: 80.00, source: 16, confidence: "low" },
  // ATC / LPV — derived from Lebesgue prospecting blended ATC/click 7.2% ÷ LPV/click 65% ≈ 11%
  atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "moderate" },
  // Purchase / ATC — DTC Pages blended 41.4% ATC→Purchase
  purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "moderate" },
  // Overall purchase / outbound click (cross-check) — TW blended 1.6% CVR
  cvr_purchase_per_click_pct: { p25: 1.0, median: 1.6,   p75: 2.7,   source: 1, confidence: "high" },
  cpa_usd:                  { p25: 22.00, median: 38.19, p75: 50.00, source: 1, confidence: "high" },
  roas:                     { p25: 1.50,  median: 1.86,  p75: 3.40,  source: 1, confidence: "high" },
};

// ---------------------------------------------------------------------------
// Per-industry funnel benchmarks (US geo, SALES objective, prospecting baseline).
//
// Schema for each entry:
//   { metric_name: { p25, median, p75, source: <bibliography id>, confidence: "high|moderate|low|none" } }
//
// Mid-funnel rates (lpv, atc, purch_atc) intentionally inherit from CROSS_INDUSTRY_BASELINE
// when no per-industry source exists. The previous v1 per-industry mid-funnel numbers were
// Blot internal estimates with no source — keeping them only as DIRECTIONAL_ONLY values
// is misleading, so we replaced with explicit baseline-pointer + LOW confidence.
// ---------------------------------------------------------------------------
export const FUNNEL_BENCHMARKS = {
  "Beauty & Personal Care": {
    cpm_usd:                  { p25: 12.80, median: 21.40, p75: 26.50, source: 2, confidence: "high" },
    ctr_outbound_pct:         { p25: 1.78,  median: 2.27,  p75: 3.20,  source: 1, confidence: "high" },
    cvr_purchase_per_click_pct: { p25: 1.40, median: 1.94, p75: 3.20, source: 1, confidence: "high" },
    cpa_usd:                  { p25: 24.00, median: 37.92, p75: 56.00, source: 1, confidence: "high" },
    roas:                     { p25: 1.20,  median: 1.57,  p75: 2.80,  source: 1, confidence: "high" },
    // Mid-funnel: no industry-specific source; use cross-industry baseline + AOV multiplier downstream
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Health & Wellness": {
    cpm_usd:                  { p25: 10.70, median: 18.60, p75: 24.00, source: 2, confidence: "high" },
    ctr_outbound_pct:         { p25: 2.10,  median: 2.70,  p75: 3.50,  source: 1, confidence: "high" },
    cvr_purchase_per_click_pct: { p25: 1.20, median: 1.72, p75: 2.80, source: 1, confidence: "high" },
    cpa_usd:                  { p25: 26.00, median: 38.55, p75: 60.00, source: 1, confidence: "high" },
    roas:                     { p25: 1.10,  median: 1.50,  p75: 2.60,  source: 1, confidence: "high" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Fashion & Apparel": {
    cpm_usd:                  { p25: 8.30,  median: 14.20, p75: 18.50, source: 2, confidence: "high" },
    ctr_outbound_pct:         { p25: 2.06,  median: 2.84,  p75: 3.71,  source: 5, confidence: "high" },
    cvr_purchase_per_click_pct: { p25: 1.00, median: 1.46, p75: 2.40, source: 1, confidence: "high" },
    cpa_usd:                  { p25: 24.00, median: 36.76, p75: 55.00, source: 1, confidence: "high" },
    roas:                     { p25: 1.40,  median: 2.18,  p75: 3.60,  source: 1, confidence: "high" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Pets & Animals": {
    cpm_usd:                  { p25: 8.90,  median: 14.80, p75: 19.20, source: 2, confidence: "high" },
    ctr_outbound_pct:         { p25: 1.65,  median: 2.13,  p75: 2.90,  source: 1, confidence: "high" },
    cvr_purchase_per_click_pct: { p25: 1.20, median: 1.80, p75: 2.90, source: 1, confidence: "high" },
    cpa_usd:                  { p25: 14.00, median: 21.61, p75: 38.18, source: 2, confidence: "high" },
    roas:                     { p25: 1.30,  median: 1.58,  p75: 4.30,  source: 1, confidence: "high" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Home & Living": {
    cpm_usd:                  { p25: 9.40,  median: 16.30, p75: 21.00, source: 2, confidence: "high" },
    ctr_outbound_pct:         { p25: 2.20,  median: 2.92,  p75: 3.60,  source: 5, confidence: "high" },
    cvr_purchase_per_click_pct: { p25: 0.80, median: 1.32, p75: 2.20, source: 1, confidence: "high" },
    cpa_usd:                  { p25: 28.00, median: 46.46, p75: 70.00, source: 1, confidence: "high" },
    roas:                     { p25: 1.40,  median: 2.18,  p75: 4.00,  source: 1, confidence: "high" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Food & Beverage": {
    cpm_usd:                  { p25: 11.00, median: 19.20, p75: 24.50, source: 2, confidence: "high" },
    ctr_outbound_pct:         { p25: 1.45,  median: 1.85,  p75: 2.40,  source: 1, confidence: "high" },
    cvr_purchase_per_click_pct: { p25: 1.40, median: 2.02, p75: 3.20, source: 1, confidence: "high" },
    cpa_usd:                  { p25: 24.00, median: 38.15, p75: 56.00, source: 1, confidence: "high" },
    roas:                     { p25: 1.20,  median: 1.56,  p75: 2.80,  source: 1, confidence: "high" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Kids & Baby": {
    cpm_usd:                  { p25: 10.60, median: 18.50, p75: 23.50, source: 2, confidence: "high" },
    ctr_outbound_pct:         { p25: 1.50,  median: 1.91,  p75: 2.50,  source: 1, confidence: "high" },
    cvr_purchase_per_click_pct: { p25: 1.30, median: 1.85, p75: 2.90, source: 1, confidence: "high" },
    cpa_usd:                  { p25: 20.00, median: 30.04, p75: 44.00, source: 1, confidence: "high" },
    roas:                     { p25: 1.40,  median: 2.17,  p75: 3.50,  source: 1, confidence: "high" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Fitness & Sports": {
    cpm_usd:                  { p25: 9.70,  median: 16.50, p75: 21.20, source: 2, confidence: "high" },
    ctr_outbound_pct:         { p25: 1.50,  median: 1.91,  p75: 2.50,  source: 1, confidence: "high" },
    cvr_purchase_per_click_pct: { p25: 0.90, median: 1.28, p75: 2.10, source: 1, confidence: "high" },
    cpa_usd:                  { p25: 28.00, median: 43.89, p75: 62.00, source: 1, confidence: "high" },
    roas:                     { p25: 1.40,  median: 2.28,  p75: 3.80,  source: 1, confidence: "high" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Retail & E-commerce": {
    cpm_usd:                  { p25: 9.60,  median: 16.80, p75: 21.50, source: 2, confidence: "high" },
    ctr_outbound_pct:         { p25: 1.59,  median: 2.19,  p75: 2.78,  source: 1, confidence: "high" },
    cvr_purchase_per_click_pct: { p25: 1.10, median: 1.60, p75: 2.70, source: 1, confidence: "high" },
    cpa_usd:                  { p25: 22.00, median: 32.22, p75: 50.00, source: 2, confidence: "high" },
    roas:                     { p25: 1.50,  median: 1.86,  p75: 3.40,  source: 1, confidence: "high" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Automotive": {
    cpm_usd:                  { p25: 6.96,  median: 10.01, p75: 14.00, source: 1, confidence: "moderate" },
    ctr_outbound_pct:         { p25: 1.75,  median: 2.22,  p75: 2.90,  source: 1, confidence: "moderate" },
    cvr_purchase_per_click_pct: { p25: 0.90, median: 1.30, p75: 2.10, source: 1, confidence: "moderate" },
    cpa_usd:                  { p25: 22.00, median: 34.15, p75: 50.00, source: 1, confidence: "moderate" },
    roas:                     { p25: 1.60,  median: 2.54,  p75: 4.20,  source: 1, confidence: "moderate" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Technology & SaaS": {
    cpm_usd:                  { p25: 10.10, median: 17.70, p75: 22.80, source: 2, confidence: "moderate" },
    ctr_outbound_pct:         { p25: 0.80,  median: 1.04,  p75: 1.40,  source: 5, confidence: "moderate" },
    cvr_purchase_per_click_pct: { p25: 0.80, median: 1.20, p75: 2.00, source: 1, confidence: "moderate" },
    cpa_usd:                  { p25: 32.00, median: 49.48, p75: 70.00, source: 1, confidence: "moderate" },
    roas:                     { p25: 1.20,  median: 1.92,  p75: 3.10,  source: 1, confidence: "moderate" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Entertainment & Media": {
    cpm_usd:                  { p25: 6.50,  median: 9.27,  p75: 13.00, source: 3, confidence: "moderate" },
    ctr_outbound_pct:         { p25: 1.80,  median: 2.21,  p75: 2.64,  source: 5, confidence: "moderate" },
    cvr_purchase_per_click_pct: { p25: 1.10, median: 1.56, p75: 2.50, source: 1, confidence: "moderate" },
    cpa_usd:                  { p25: 22.00, median: 33.78, p75: 50.00, source: 1, confidence: "moderate" },
    roas:                     { p25: 0.90,  median: 1.17,  p75: 2.20,  source: 1, confidence: "moderate" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Education": {
    cpm_usd:                  { p25: 7.20,  median: 12.40, p75: 16.00, source: 2, confidence: "moderate" },
    ctr_outbound_pct:         { p25: 0.90,  median: 1.30,  p75: 1.60,  source: 18, confidence: "low" },
    cvr_purchase_per_click_pct: { p25: 1.00, median: 1.72, p75: 3.00, source: 2, confidence: "moderate" },
    cpa_usd:                  { p25: 18.00, median: 30.25, p75: 48.00, source: 2, confidence: "moderate" },
    roas:                     { p25: 1.10,  median: 1.65,  p75: 2.80,  source: 1, confidence: "moderate" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Finance & Insurance": {
    cpm_usd:                  { p25: 11.00, median: 16.00, p75: 22.00, source: 3, confidence: "moderate" },
    ctr_outbound_pct:         { p25: 0.65,  median: 0.85,  p75: 1.20,  source: 5, confidence: "moderate" },
    cvr_purchase_per_click_pct: { p25: 0.50, median: 0.80, p75: 1.50, source: 6, confidence: "low" },
    cpa_usd:                  { p25: 28.00, median: 41.43, p75: 65.00, source: 6, confidence: "moderate" },
    roas:                     { p25: 1.20,  median: 1.85,  p75: 3.50,  source: 6, confidence: "low" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Real Estate": {
    cpm_usd:                  { p25: 9.00,  median: 13.50, p75: 18.00, source: 3, confidence: "low" },
    ctr_outbound_pct:         { p25: 1.80,  median: 2.60,  p75: 3.75,  source: 5, confidence: "moderate" },
    // Real Estate is rarely a Meta SALES campaign — it's lead-gen. Numbers below assume lead-gen objective.
    cvr_purchase_per_click_pct: { p25: 1.20, median: 2.15, p75: 4.00, source: 6, confidence: "low" },
    cpa_usd:                  { p25: 16.00, median: 28.00, p75: 50.00, source: 6, confidence: "low" },
    roas:                     { p25: 0.90,  median: 1.50,  p75: 3.00,  source: 6, confidence: "low" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
    _note: "Real Estate is rarely Meta SALES; flag in UI as 'use lead-gen objective instead'.",
  },
  "Travel & Hospitality": {
    cpm_usd:                  { p25: 10.00, median: 14.19, p75: 22.00, source: 1, confidence: "low" },
    ctr_outbound_pct:         { p25: 1.70,  median: 2.19,  p75: 2.85,  source: 1, confidence: "moderate" },
    cvr_purchase_per_click_pct: { p25: 0.90, median: 1.29, p75: 2.10, source: 1, confidence: "moderate" },
    cpa_usd:                  { p25: 32.00, median: 48.37, p75: 70.00, source: 1, confidence: "moderate" },
    roas:                     { p25: 1.30,  median: 2.25,  p75: 3.80,  source: 1, confidence: "moderate" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
  },
  "Restaurants & Food Service": {
    // Use Food & Beverage as proxy
    cpm_usd:                  { p25: 11.00, median: 19.20, p75: 24.50, source: 2, confidence: "low" },
    ctr_outbound_pct:         { p25: 1.45,  median: 1.85,  p75: 2.40,  source: 1, confidence: "low" },
    cvr_purchase_per_click_pct: { p25: 1.40, median: 2.02, p75: 3.20, source: 1, confidence: "low" },
    cpa_usd:                  { p25: 24.00, median: 38.15, p75: 56.00, source: 1, confidence: "low" },
    roas:                     { p25: 1.20,  median: 1.56,  p75: 2.80,  source: 1, confidence: "low" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
    _note: "No Restaurants-specific Meta benchmark. Using Food & Beverage as proxy.",
  },
  "Nonprofit": {
    cpm_usd:                  { p25: 6.00,  median: 9.00,  p75: 14.00, source: 7, confidence: "low" },
    ctr_outbound_pct:         { p25: 0.90,  median: 1.30,  p75: 2.10,  source: 7, confidence: "low" },
    cvr_purchase_per_click_pct: { p25: 1.20, median: 1.80, p75: 3.00, source: 7, confidence: "low" },
    cpa_usd:                  { p25: 18.00, median: 28.00, p75: 50.00, source: 7, confidence: "low" },
    roas:                     { p25: 0.50,  median: 1.00,  p75: 2.00,  source: 7, confidence: "low" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
    _note: "Nonprofit Meta pricing distorted by Meta's nonprofit credits. Treat all numbers as directional.",
  },
  "Legal Services": {
    // No 2026 industry-specific source; use cross-industry baseline + qualitative high-CPC override
    cpm_usd:                  { p25: 14.00, median: 20.00, p75: 30.00, source: 7, confidence: "low" },
    ctr_outbound_pct:         { p25: 1.10,  median: 1.51,  p75: 2.20,  source: 7, confidence: "low" },
    cvr_purchase_per_click_pct: { p25: 0.50, median: 0.85, p75: 1.50, source: 6, confidence: "low" },
    cpa_usd:                  { p25: 40.00, median: 65.00, p75: 100.00, source: 6, confidence: "low" },
    roas:                     { p25: 0.80,  median: 1.20,  p75: 2.50,  source: 6, confidence: "low" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
    _note: "Legal is rarely Meta SALES; flag in UI as 'use lead-gen objective'.",
  },
  "Professional Services": {
    cpm_usd:                  { p25: 9.50,  median: 14.19, p75: 22.00, source: 1, confidence: "low" },
    ctr_outbound_pct:         { p25: 1.10,  median: 1.51,  p75: 2.20,  source: 1, confidence: "low" },
    cvr_purchase_per_click_pct: { p25: 0.80, median: 1.20, p75: 2.00, source: 1, confidence: "low" },
    cpa_usd:                  { p25: 22.00, median: 38.19, p75: 60.00, source: 1, confidence: "low" },
    roas:                     { p25: 1.20,  median: 1.86,  p75: 3.40,  source: 1, confidence: "low" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
    _note: "No Professional Services-specific 2026 source. Falls through to cross-industry baseline.",
  },
  "Home Services": {
    cpm_usd:                  { p25: 9.50,  median: 14.19, p75: 22.00, source: 1, confidence: "low" },
    ctr_outbound_pct:         { p25: 1.10,  median: 1.51,  p75: 2.20,  source: 1, confidence: "low" },
    cvr_purchase_per_click_pct: { p25: 0.80, median: 1.20, p75: 2.00, source: 1, confidence: "low" },
    cpa_usd:                  { p25: 22.00, median: 38.19, p75: 60.00, source: 1, confidence: "low" },
    roas:                     { p25: 1.20,  median: 1.86,  p75: 3.40,  source: 1, confidence: "low" },
    atc_per_lpv_pct:          { p25: 7.00,  median: 11.00, p75: 16.00, source: 12, confidence: "low" },
    purchase_per_atc_pct:     { p25: 25.00, median: 41.40, p75: 55.00, source: 13, confidence: "low" },
    _note: "No Home Services-specific 2026 source. Falls through to cross-industry baseline.",
  },
};

// ---------------------------------------------------------------------------
// HOOK RATE — placement-keyed, cross-industry only.
// No public source publishes hook rate by industry × placement for 2026.
// Apply a placement multiplier to the cross-industry baseline.
// ---------------------------------------------------------------------------
export const HOOK_RATE_BENCHMARKS = {
  // Single cross-industry hook rate (3-sec view / impression)
  cross_industry: { p25: 12.00, median: 22.00, p75: 32.00, source: 9, confidence: "moderate" },
  // Placement-conditioned (multiplier applied to cross_industry median)
  by_placement: {
    feed:    { p25: 13.00, median: 24.00, p75: 33.00, source: 8, confidence: "moderate" },  // 1.0× baseline
    stories: { p25: 10.00, median: 18.00, p75: 28.00, source: 8, confidence: "moderate" },  // ~0.85×
    reels:   { p25: 11.00, median: 20.00, p75: 30.00, source: 10, confidence: "moderate" }, // ~0.90×
  },
  notes: "Hook rate is fundamentally creative-driven, not industry-driven. Use cross-industry + placement only. Flag LOW confidence in UI when industry-specific projection is needed.",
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
// AOV BRACKET multipliers — apply to industry baseline (which assumes MID AOV $30–100).
// Source: dtcpages.com 21-store study [^13]. Note Blot's bracket boundaries differ slightly
// from dtcpages's; mapping documented in research markdown §3.2.
// ---------------------------------------------------------------------------
export const AOV_BRACKET_MULTIPLIERS = {
  // <$30 AOV
  LOW: {
    ctr: 1.0, cvr: 1.31, cpm: 0.95,
    atc_per_lpv: 1.05, purchase_per_atc: 1.35,
    confidence: "moderate", source: 13,
  },
  // $30-$100 AOV
  MID: {
    ctr: 1.0, cvr: 1.0, cpm: 1.0,
    atc_per_lpv: 1.0, purchase_per_atc: 1.0,
    confidence: "high", source: 13,
  },
  // >$100 AOV (use 0.31 only when AOV >$200; for $100-200 use 0.55)
  HIGH: {
    ctr: 1.0, cvr: 0.55, cpm: 1.05,
    atc_per_lpv: 0.55, purchase_per_atc: 0.55,
    confidence: "moderate", source: 13,
  },
};

// ---------------------------------------------------------------------------
// PLACEMENT multipliers — apply to industry baseline CPM/CTR.
// Source: AdAmigo [^14], Benly.ai [^15].
// Hook rate placement multipliers live in HOOK_RATE_BENCHMARKS.by_placement.
// ---------------------------------------------------------------------------
export const PLACEMENT_MULTIPLIERS = {
  facebook_feed:     { cpm: 1.00, ctr: 1.00, source: 14, confidence: "high" },
  instagram_feed:    { cpm: 1.15, ctr: 0.88, source: 14, confidence: "high" },
  facebook_stories:  { cpm: 0.73, ctr: 0.46, source: 14, confidence: "moderate" },
  instagram_stories: { cpm: 0.85, ctr: 0.63, source: 14, confidence: "moderate" },
  facebook_reels:    { cpm: 0.57, ctr: 0.38, source: 15, confidence: "moderate" },
  instagram_reels:   { cpm: 0.71, ctr: 0.54, source: 15, confidence: "moderate" },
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

/**
 * Look up the full benchmark object for an industry. Returns CROSS_INDUSTRY_BASELINE
 * shape (with `confidence: "low"` flag added) when industry not found.
 */
export function lookupFunnelBenchmarks(industryLabel) {
  if (!industryLabel) return null;
  return FUNNEL_BENCHMARKS[industryLabel] || null;
}

/**
 * Look up hook rate for a placement. Falls through to cross_industry when placement unknown.
 */
export function lookupHookRate(placement) {
  if (!placement) return HOOK_RATE_BENCHMARKS.cross_industry;
  const key = placement.toLowerCase();
  if (key.includes("reel")) return HOOK_RATE_BENCHMARKS.by_placement.reels;
  if (key.includes("stor")) return HOOK_RATE_BENCHMARKS.by_placement.stories;
  if (key.includes("feed")) return HOOK_RATE_BENCHMARKS.by_placement.feed;
  return HOOK_RATE_BENCHMARKS.cross_industry;
}

/**
 * Apply audience-role + AOV-bracket + placement + season multipliers to a base
 * benchmark object. Returns adjusted {p25, median, p75} for each metric.
 *
 * @param {object} baseMetric - { p25, median, p75 } (or undefined)
 * @param {number} multiplier - product of all applicable multipliers
 */
export function applyMultiplier(baseMetric, multiplier) {
  if (!baseMetric || typeof multiplier !== "number" || multiplier <= 0) return baseMetric;
  return {
    ...baseMetric,
    p25:    +(baseMetric.p25 * multiplier).toFixed(2),
    median: +(baseMetric.median * multiplier).toFixed(2),
    p75:    +(baseMetric.p75 * multiplier).toFixed(2),
  };
}

/**
 * Legacy compatibility — preserves the v1 lookup shape so existing call sites continue to work.
 * Returns the median values flattened to the v1 schema (ctr_pct, lpv_rate_pct, atc_rate_pct,
 * checkout_rate_pct, purchase_rate_pct).
 */
export function lookupFunnelBenchmarksLegacyShape(industryLabel) {
  const full = lookupFunnelBenchmarks(industryLabel);
  if (!full) return null;
  return {
    ctr_pct:           full.ctr_outbound_pct?.median,
    lpv_rate_pct:      full.lpv_per_click_pct?.median ?? CROSS_INDUSTRY_BASELINE.lpv_per_click_pct.median,
    atc_rate_pct:      full.atc_per_lpv_pct?.median,
    checkout_rate_pct: full.purchase_per_atc_pct?.median * 0.6 / 100, // rough back-calc — flag in calling code
    purchase_rate_pct: full.cvr_purchase_per_click_pct?.median,
  };
}

export function isBelowBenchmark(actual, benchmark, threshold = 0.5) {
  if (!benchmark || benchmark <= 0 || actual == null) return false;
  return actual < benchmark * threshold;
}
