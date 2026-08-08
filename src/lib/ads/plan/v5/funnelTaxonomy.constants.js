/**
 * Funnel taxonomy definitions for v5 plans.
 *
 * Master doc Section 5: video creatives have 6 stages, static creatives 5
 * (hook stage skipped — no research-backed static-equivalent attention metric).
 * Each stage carries observability prerequisites consumed by Phase F analyzer.
 *
 * TWO taxonomies today. They share the top of the funnel (impression → hook →
 * click → lpv, all Meta-native or pixel-pageview) and diverge below it, because
 * the thing being counted genuinely differs:
 *
 *   ecom_dtc_v1   — cart → checkout → purchase. Money changes hands on the
 *                   landing path, inside the attribution window.
 *   saas_signup_v1 — signup → paid conversion. The ad drives a free signup or
 *                   trial; revenue arrives days or weeks later, usually OUTSIDE
 *                   the 7-day click window, so `paid` is a business metric the
 *                   plan reasons about but Meta cannot optimize on.
 *
 * Picking the wrong one is not cosmetic: resolveExpectedBands walks whichever
 * catalog it's given and sends the Tier 2 LLM off to research every metric in
 * it. Handed the ecom catalog, a SaaS plan comes back with a confident,
 * cited "add to cart rate" for a product that has no cart.
 */

// Source: master doc Section 5 funnel taxonomy | confidence: HIGH
export const FUNNEL_TAXONOMY_ID = "ecom_dtc_v1";

// Source: same first-principles design, applied to signup-led funnels | confidence: HIGH
export const SAAS_FUNNEL_TAXONOMY_ID = "saas_signup_v1";

/** Every taxonomy id the plan schema accepts. */
export const FUNNEL_TAXONOMY_IDS = Object.freeze([FUNNEL_TAXONOMY_ID, SAAS_FUNNEL_TAXONOMY_ID]);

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

// ── saas_signup_v1 ────────────────────────────────────────────────────────
// Same top of funnel, different floor. `signup` is the event the ad actually
// optimizes on (a Lead / CompleteRegistration / StartTrial fire); `paid` is
// the business outcome that follows it, tracked for economics but NOT
// optimizable — see PAID_CONVERSION_IS_OUT_OF_WINDOW below.

export const SAAS_VIDEO_STAGES = Object.freeze([
  "impression",
  "hook",
  "click",
  "lpv",
  "signup",
  "paid",
]);

export const SAAS_STATIC_STAGES = Object.freeze([
  "impression",
  "click",
  "lpv",
  "signup",
  "paid",
]);

// `signup` needs only a pixel firing a registration-class event — no store
// integration, which is why the ecom `atc` prereq (shopify_or_woo_connected)
// has no analogue here. `paid` needs CAPI because the conversion usually
// happens server-side on a later session the browser pixel never sees.
export const SAAS_STAGE_REQUIRES = Object.freeze({
  impression: [],
  hook: [],
  click: [],
  lpv: ["pixel_installed", "pixel_emq_pageview_>=4"],
  signup: ["pixel_installed", "pixel_emq_lead_>=5"],
  paid: ["pixel_installed", "capi_recommended"],
});

/**
 * Why `paid` is never an optimization target.
 *
 * Meta's default attribution is 7-day click / 1-day view. Trial-to-paid and
 * free-to-paid conversions land well outside that for most SaaS, so the event
 * either never attributes back to the ad or attributes so sparsely that it
 * cannot train delivery. The plan reasons about `paid` for economics; the
 * strategist optimizes on `signup`. Surfaced to the LLM in buildChoicePrompt.
 *
 * Source: Meta attribution windows (7d click / 1d view default) | confidence: HIGH
 */
export const PAID_CONVERSION_IS_OUT_OF_WINDOW = true;

export const SAAS_SIGNUP_V1 = Object.freeze({
  id: SAAS_FUNNEL_TAXONOMY_ID,
  video_stages: SAAS_VIDEO_STAGES,
  static_stages: SAAS_STATIC_STAGES,
  stage_requires: SAAS_STAGE_REQUIRES,
});

const TAXONOMIES = Object.freeze({
  [FUNNEL_TAXONOMY_ID]: ECOM_DTC_V1,
  [SAAS_FUNNEL_TAXONOMY_ID]: SAAS_SIGNUP_V1,
});

/** Resolve a taxonomy definition by id, defaulting to ecom (the v5 original). */
export function funnelTaxonomy(taxonomyId) {
  return TAXONOMIES[taxonomyId] || ECOM_DTC_V1;
}

export function stagesForCreativeMix(creativeMix = "mixed", taxonomyId = FUNNEL_TAXONOMY_ID) {
  // Master doc Section 5: mixed defaults to video shape; per-ad filtering is
  // the analyzer's job. static_only collapses to 5 stages.
  const tax = funnelTaxonomy(taxonomyId);
  return creativeMix === "static_only" ? tax.static_stages : tax.video_stages;
}

/** Optimization events whose terminal conversion is a registration, not a sale. */
export const SIGNUP_CLASS_EVENTS = new Set(["LEAD", "COMPLETE_REGISTRATION", "SUBSCRIBE"]);

/**
 * Pick the taxonomy for a plan from what the business actually sells and how
 * it converts. Deliberately NOT keyed on industry — a SaaS-industry brand
 * selling a one-off physical product runs an ecom funnel, and a retailer
 * selling a subscription box runs a signup funnel.
 *
 * The signal that matters is whether money changes hands on the ad's landing
 * path. `subscription` and `service` products don't take payment there;
 * physical and digital products do.
 *
 * @param {Object} args
 * @param {string|null} [args.productType] - products.product_type enum
 * @param {string|null} [args.businessModel] - inferBusinessModel result (fallback only)
 * @param {string|null} [args.conversionEvent] - chosen optimization event, when known
 * @returns {string} a FUNNEL_TAXONOMY_IDS member
 */
export function resolveFunnelTaxonomyId({ productType, businessModel, conversionEvent } = {}) {
  // An explicit signup-class optimization event is the strongest signal there
  // is — it means the strategist already decided the terminal event is a
  // registration, whatever the catalog says the product is.
  if (SIGNUP_CLASS_EVENTS.has(conversionEvent)) return SAAS_FUNNEL_TAXONOMY_ID;
  if (conversionEvent === "PURCHASE") return FUNNEL_TAXONOMY_ID;

  if (productType === "subscription" || productType === "service") return SAAS_FUNNEL_TAXONOMY_ID;
  if (productType === "physical_product" || productType === "digital_product") return FUNNEL_TAXONOMY_ID;

  // No product type on the row (legacy Shopify imports, manual products created
  // before the enum landed). Fall back to the industry-derived model.
  if (businessModel === "saas" || businessModel === "service") return SAAS_FUNNEL_TAXONOMY_ID;
  return FUNNEL_TAXONOMY_ID;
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
//   per_ad      — no historical reader; falls through to Tier 2 (LLM research)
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

// ──────────────────────────────────────────────────────────────────────────
// saas_signup_v1 band catalog — 13 entries.
//
// Shares delivery + creative + the top four stages with ecom verbatim (same
// metric keys, so Tier 1 product_learnings readers and the analyzer keep
// working unchanged). Diverges below the fold:
//
//   atc, purchase          → signup, paid
//   ic_per_atc,
//   purchase_per_ic        → signup_to_paid          (one rate, not two)
//   aov                    → ltv                     (recurring, not per-order)
//
// roas + margin_adjusted_roas keep their keys because the math is identical
// once `ltv` stands in for `aov`. That's deliberate: addSyntheticPlanLevelBands
// computes margin_adjusted_roas from the roas band and margin%, and it should
// not need to know which funnel it's in.
// ──────────────────────────────────────────────────────────────────────────

const SHARED_TOP_OF_FUNNEL = ALL_BAND_METRICS.filter((m) =>
  ["impression", "hook", "click", "lpv", "cpm", "frequency", "hold_rate", "cpc"].includes(m.metric),
);

// Source: first-principles design applied to signup funnels 2026-08-07 | confidence: HIGH
export const SAAS_BAND_METRICS = Object.freeze([
  ...SHARED_TOP_OF_FUNNEL.filter((m) => m.kind === "stage"),

  { kind: "stage", metric: "signup", display_name: "Signup rate",
    unit: "rate_pct", grain: "per_campaign", requires: SAAS_STAGE_REQUIRES.signup },
  { kind: "stage", metric: "paid", display_name: "Paid conversion rate",
    unit: "rate_pct", grain: "per_campaign", requires: SAAS_STAGE_REQUIRES.paid },

  ...SHARED_TOP_OF_FUNNEL.filter((m) => m.kind !== "stage"),

  // INTENT (1) — the single rate that matters between signup and revenue.
  { kind: "intent", metric: "signup_to_paid", display_name: "Signup to paid rate",
    unit: "rate_pct", grain: "per_campaign",
    requires: ["pixel_installed", "capi_recommended"] },

  // REVENUE (3) — `ltv` replaces `aov` as the per-customer value base. Its
  // requires list is empty on purpose: unlike AOV, lifetime value is a
  // business input the owner states, not something the pixel can measure
  // inside an attribution window.
  { kind: "revenue", metric: "ltv", display_name: "Customer lifetime value",
    unit: "currency_cents", grain: "per_product", requires: [] },
  { kind: "revenue", metric: "roas", display_name: "Return on ad spend",
    unit: "ratio", grain: "per_campaign",
    requires: ["pixel_installed", "capi_recommended"] },
  { kind: "revenue", metric: "margin_adjusted_roas", display_name: "Margin-adjusted ROAS",
    unit: "ratio", grain: "per_campaign",
    requires: ["pixel_installed", "capi_recommended"] },
]);

const BAND_CATALOGS = Object.freeze({
  [FUNNEL_TAXONOMY_ID]: ALL_BAND_METRICS,
  [SAAS_FUNNEL_TAXONOMY_ID]: SAAS_BAND_METRICS,
});

/**
 * Union of every catalog, deduped by metric key (first definition wins).
 *
 * For the two consumers that work by metric key without knowing the plan's
 * taxonomy: the Tier 2 research Zod enum (which must ACCEPT `signup` back from
 * the LLM) and the Tier 1 product_learnings reader (which scans for anything
 * it has a historical extractor for). Anything that builds a plan's band list
 * must use bandMetricsForCreativeMix with a real taxonomy id instead — this
 * union is not a funnel, it's a vocabulary.
 */
export const EVERY_BAND_METRIC = Object.freeze(
  Object.values(BAND_CATALOGS)
    .flat()
    .filter((m, i, all) => all.findIndex((o) => o.metric === m.metric) === i),
);

// Source: kind enum from ALL_BAND_METRICS | confidence: HIGH
export const BAND_KINDS = Object.freeze(["stage", "delivery", "creative", "intent", "revenue"]);

// Source: tier provenance taxonomy (3-tier cascade) | confidence: HIGH
export const BAND_TIERS = Object.freeze([
  "tier1_product_learnings",  // per-campaign metrics from this product's past campaigns
  "tier1_brand_aggregate",    // brand-level fallback (across products)
  "tier2_llm_research",       // LLM research with cited sources
  "tier3_unavailable",        // AI-down sentinel; band has null low/high
]);

/**
 * Return the band metric catalog for a taxonomy, filtered by creative mix.
 * Static-only campaigns drop video-only metrics (hook, hold_rate).
 *
 * @param {"video"|"static_only"|"mixed"} [creativeMix="mixed"]
 * @param {string} [taxonomyId] - defaults to ecom_dtc_v1 (the v5 original)
 * @returns {ReadonlyArray<typeof ALL_BAND_METRICS[number]>}
 */
export function bandMetricsForCreativeMix(creativeMix = "mixed", taxonomyId = FUNNEL_TAXONOMY_ID) {
  const catalog = BAND_CATALOGS[taxonomyId] || ALL_BAND_METRICS;
  if (creativeMix !== "static_only") return catalog;
  return catalog.filter((m) => {
    const formats = m.applies_to?.creative_format;
    return !formats || formats.includes("static");
  });
}

/**
 * Look up the static schema for a single band metric.
 *
 * Searches the named taxonomy's catalog first, then falls back to scanning
 * every catalog — callers like researchBenchmarkBands resolve a schema by
 * metric key alone and shouldn't have to thread a taxonomy through just to
 * look up a shared metric like `cpm`.
 *
 * Returns undefined if the metric key is unknown everywhere.
 */
export function bandMetricSchema(metric, taxonomyId = FUNNEL_TAXONOMY_ID) {
  const preferred = (BAND_CATALOGS[taxonomyId] || ALL_BAND_METRICS).find((m) => m.metric === metric);
  if (preferred) return preferred;
  for (const catalog of Object.values(BAND_CATALOGS)) {
    const hit = catalog.find((m) => m.metric === metric);
    if (hit) return hit;
  }
  return undefined;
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
