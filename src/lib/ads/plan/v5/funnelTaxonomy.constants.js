/**
 * Funnel taxonomy definitions for v5 SALES + ecom_dtc plans.
 *
 * Master doc Section 5: video creatives have 6 stages, static creatives 5
 * (hook stage skipped — no research-backed static-equivalent attention metric).
 * Each stage carries observability prerequisites consumed by Phase F analyzer.
 */

// Source: master doc Section 5 funnel taxonomy | confidence: HIGH
export const FUNNEL_TAXONOMY_ID = "ecom_dtc_v1";

// Source: master doc Section 5 video stages | confidence: HIGH
export const VIDEO_STAGES = Object.freeze([
  "impression",
  "hook",
  "click",
  "lpv",
  "atc",
  "purchase",
]);

// Source: master doc Section 5 static stages | confidence: HIGH
export const STATIC_STAGES = Object.freeze([
  "impression",
  "click",
  "lpv",
  "atc",
  "purchase",
]);

// Source: master doc Section 5 per-stage prereq table | confidence: HIGH
export const STAGE_REQUIRES = Object.freeze({
  impression: [],
  hook: [], // Meta-native delivery metric, no prereqs
  click: [], // outbound_click is Meta-native
  lpv: ["pixel_installed", "pixel_emq_pageview_>=4"],
  atc: ["pixel_installed", "shopify_or_woo_connected", "pixel_emq_atc_>=5"],
  purchase: ["pixel_installed", "capi_recommended", "pixel_emq_purchase_>=6"],
});

export const ECOM_DTC_V1 = Object.freeze({
  id: FUNNEL_TAXONOMY_ID,
  video_stages: VIDEO_STAGES,
  static_stages: STATIC_STAGES,
  stage_requires: STAGE_REQUIRES,
});

export function stagesForCreativeMix(creativeMix = "mixed") {
  // Master doc Section 5: mixed defaults to video shape; per-ad filtering is
  // the analyzer's job. static_only collapses to 5 stages.
  return creativeMix === "static_only" ? STATIC_STAGES : VIDEO_STAGES;
}

// ──────────────────────────────────────────────────────────────────────────
// Unified band metric catalog — 15 entries, kind-tagged.
//
// Replaces the stage-only taxonomy as the source of truth for what bands the
// plan carries. Each entry is the static schema for one band — the data
// (low/high/source/confidence) is filled by the resolver at plan generation.
//
// kind taxonomy:
//   stage    — funnel chart axis (impression → hook → click → lpv → atc → purchase)
//   delivery — auction + reach signals (cpm, frequency)
//   creative — per-ad creative performance (hold_rate, cpc)
//   intent   — checkout funnel rates (ic_per_atc, purchase_per_ic)
//   revenue  — business outcomes (aov, roas, margin_adjusted_roas)
//
// grain — the natural unit of variance. Determines which Tier 1 reader applies:
//   per_ad      — read from ad_outcomes (P25/P75 across past ads)
//   per_campaign — read from product_learnings (P25/P75 across past campaigns)
//   per_product  — read from products table or product_learnings (single point + variance)
//
// applies_to — gate by creative format. Hook + hold_rate are video-only.
// ──────────────────────────────────────────────────────────────────────────

// Source: senior-engineer first-principles design 2026-05-26 | confidence: HIGH
export const ALL_BAND_METRICS = Object.freeze([
  // STAGE (6) — funnel chart axis
  { kind: "stage", metric: "impression", display_name: "Impressions",
    unit: "count", grain: "per_campaign", requires: STAGE_REQUIRES.impression },
  { kind: "stage", metric: "hook", display_name: "Hook rate (3s view)",
    unit: "rate_pct", grain: "per_ad", requires: STAGE_REQUIRES.hook,
    applies_to: { creative_format: ["video"] } },
  { kind: "stage", metric: "click", display_name: "Click-through rate (outbound)",
    unit: "rate_pct", grain: "per_ad", requires: STAGE_REQUIRES.click },
  { kind: "stage", metric: "lpv", display_name: "Landing page view rate",
    unit: "rate_pct", grain: "per_ad", requires: STAGE_REQUIRES.lpv },
  { kind: "stage", metric: "atc", display_name: "Add to cart rate",
    unit: "rate_pct", grain: "per_ad", requires: STAGE_REQUIRES.atc },
  { kind: "stage", metric: "purchase", display_name: "Purchase rate",
    unit: "rate_pct", grain: "per_campaign", requires: STAGE_REQUIRES.purchase },

  // DELIVERY (2)
  { kind: "delivery", metric: "cpm", display_name: "Cost per 1k impressions",
    unit: "cost_usd", grain: "per_ad", requires: [] },
  { kind: "delivery", metric: "frequency", display_name: "Frequency (7d window)",
    unit: "ratio", grain: "per_ad", requires: [] },

  // CREATIVE (2)
  { kind: "creative", metric: "hold_rate", display_name: "Hold rate (ThruPlay / 3s)",
    unit: "rate_pct", grain: "per_ad", requires: [],
    applies_to: { creative_format: ["video"] } },
  { kind: "creative", metric: "cpc", display_name: "Cost per link click",
    unit: "cost_usd", grain: "per_ad", requires: [] },

  // INTENT (2)
  { kind: "intent", metric: "ic_per_atc", display_name: "Initiate checkout rate",
    unit: "rate_pct", grain: "per_campaign",
    requires: ["pixel_installed", "pixel_emq_atc_>=5"] },
  { kind: "intent", metric: "purchase_per_ic", display_name: "Checkout completion rate",
    unit: "rate_pct", grain: "per_campaign",
    requires: ["pixel_installed", "pixel_emq_purchase_>=6"] },

  // REVENUE (3)
  { kind: "revenue", metric: "aov", display_name: "Average order value",
    unit: "currency_cents", grain: "per_product",
    requires: ["pixel_installed", "pixel_emq_purchase_>=6"] },
  { kind: "revenue", metric: "roas", display_name: "Return on ad spend",
    unit: "ratio", grain: "per_campaign",
    requires: ["pixel_installed", "capi_recommended", "pixel_emq_purchase_>=6"] },
  { kind: "revenue", metric: "margin_adjusted_roas", display_name: "Margin-adjusted ROAS",
    unit: "ratio", grain: "per_campaign",
    requires: ["pixel_installed", "capi_recommended", "pixel_emq_purchase_>=6"] },
]);

// Source: kind enum from ALL_BAND_METRICS | confidence: HIGH
export const BAND_KINDS = Object.freeze(["stage", "delivery", "creative", "intent", "revenue"]);

// Source: tier provenance taxonomy (3-tier cascade) | confidence: HIGH
export const BAND_TIERS = Object.freeze([
  "tier1_ad_outcomes",        // per-ad metrics from this product's past ads
  "tier1_product_learnings",  // per-campaign metrics from this product's past campaigns
  "tier1_brand_aggregate",    // brand-level fallback (across products)
  "tier2_llm_research",       // LLM research with cited sources
  "tier3_unavailable",        // AI-down sentinel; band has null low/high
]);

/**
 * Return the band metric catalog filtered by creative mix.
 * Static-only campaigns drop video-only metrics (hook, hold_rate).
 *
 * @param {"video"|"static_only"|"mixed"} [creativeMix="mixed"]
 * @returns {ReadonlyArray<typeof ALL_BAND_METRICS[number]>}
 */
export function bandMetricsForCreativeMix(creativeMix = "mixed") {
  if (creativeMix !== "static_only") return ALL_BAND_METRICS;
  return ALL_BAND_METRICS.filter((m) => {
    const formats = m.applies_to?.creative_format;
    return !formats || formats.includes("static");
  });
}

/**
 * Look up the static schema for a single band metric.
 * Returns undefined if metric key is unknown.
 */
export function bandMetricSchema(metric) {
  return ALL_BAND_METRICS.find((m) => m.metric === metric);
}

/**
 * Convert new-shape `expected_bands` array to the legacy `expected_funnel_bands`
 * shape consumed by computeFunnelStates + funnel-chart UI.
 *
 * Filters to kind="stage" entries and renames fields to the legacy contract.
 * Boundary helper — the analyzer's internal funnel_state model is stage-keyed
 * by design (per master §11), so this conversion preserves the right
 * abstraction at the boundary.
 *
 * Non-stage bands (delivery, creative, intent, revenue) pass through untouched
 * in the source `expected_bands` array; the diagnostic branches that need
 * them (deliveryFailure, hookFailure, checkoutFriction) read them directly
 * by metric key.
 *
 * @param {Array<Object>} expectedBands — new-shape ExpectedBand entries
 * @returns {Array<Object>} legacy stage-band shape
 */
export function legacyStageBandsFromExpectedBands(expectedBands) {
  if (!Array.isArray(expectedBands)) return [];
  return expectedBands
    .filter((b) => b.kind === "stage")
    .map((b) => ({
      stage: b.metric,
      low_pct: b.low,
      high_pct: b.high,
      // Impression band carries counts (not rates); preserve that for UI.
      ...(b.metric === "impression"
        ? { low_count: b.low, high_count: b.high, value_kind: "count" }
        : {}),
      source: b.source,
      confidence: b.confidence,
      data_volume: b.data_volume,
      requires: b.requires || [],
    }));
}
