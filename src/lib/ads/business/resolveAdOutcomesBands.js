/**
 * resolveAdOutcomesBands — Tier 1a of the 3-tier band cascade.
 *
 * Reads `ad_outcomes` filtered to (userId, productId) or (userId) for brand-wide
 * fallback, then computes P25/P75 bands across past ads for per-ad metrics.
 *
 * Grain: per-ad. Each row in ad_outcomes is one ad-at-verdict snapshot. The
 * P25/P75 spread of rate metrics across rows is the band.
 *
 * Sample-size gate: ad count, not binomial CI on denominators. ad_outcomes
 * captures rate metrics (ctr, hook_rate) but not the underlying impressions /
 * clicks counts needed for binomial CI math. Ad count is a pragmatic proxy:
 *   - ≥5 ads → directional ("smb" tier)
 *   - ≥20 ads → confident ("tight" tier)
 *
 * Recency gate: 365-day lookback. Matches existing L1/L2 lookback window so
 * stale ads don't bias the band.
 *
 * Captured metrics today (per writeAdOutcome.js):
 *   ctr, hook_rate, frequency, cpa_cents, roas, spend_cents, conversions, days_running
 *
 * Unavailable today (returns null → resolver falls through to Tier 2):
 *   cpm, cpc, hold_rate, lpv_rate, atc_rate, conversion_value (for AOV)
 *
 * Extending writeAdOutcome.js to capture {cpm_cents, link_clicks, lpv_count,
 * atc_count, conversion_value_cents, hold_rate_pct, impressions} would expand
 * Tier 1a coverage. Tracked separately from the bands architecture.
 */

import { ALL_BAND_METRICS } from "@/lib/ads/plan/v5/funnelTaxonomy.constants";

// Source: practitioner rule for per-ad rate aggregation | confidence: MODERATE
const AD_COUNT_FLOOR_SMB = 5;
const AD_COUNT_FLOOR_TIGHT = 20;

// Source: master §6 recency gate (matches L1/L2) | confidence: HIGH
const RECENCY_DAYS = 365;

// Per-metric extractors. Map our unified-band metric key to the field path in
// metrics_at_verdict. Returns null when the metric isn't captured today.
const METRIC_EXTRACTORS = Object.freeze({
  click:     (m) => m?.ctr ?? null,
  hook:      (m) => m?.hook_rate ?? null,
  frequency: (m) => m?.frequency ?? null,
  roas:      (m) => m?.roas ?? null,
  // cpa is a cost metric, not a stage rate, but lives in ad_outcomes — surface
  // it for downstream cost-band consumers that want per-ad CPA spread.
  cpa:       (m) => (typeof m?.cpa_cents === "number" ? m.cpa_cents / 100 : null),

  // NOT CAPTURED TODAY — see file header. Returning null lets the resolver
  // fall through to Tier 2 (LLM) for these metrics.
  cpm:               () => null,
  cpc:               () => null,
  hold_rate:         () => null,
  lpv:               () => null,
  atc:               () => null,
  purchase:          () => null, // per_campaign grain anyway, lives in Tier 1b
  impression:        () => null, // per_campaign projection, not historical
  ic_per_atc:        () => null,
  purchase_per_ic:   () => null,
  aov:               () => null,
  margin_adjusted_roas: () => null,
});

/**
 * @param {Object} args
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} [args.productId] — When omitted, brand-wide scope (Tier 1c fallback).
 * @returns {Promise<Map<string, Object>>} Map of metric_name → band entry.
 *   Missing keys mean "no Tier 1a band for this metric; fall through."
 */
export async function resolveAdOutcomesBands({ supabase, userId, productId } = {}) {
  const bands = new Map();
  if (!supabase || !userId) return bands;

  let query = supabase.from("ad_outcomes")
    .select("created_at, metrics_at_verdict, ad_id, generated_ads!inner(product_id)")
    .eq("user_id", userId);

  if (productId) {
    query = query.eq("generated_ads.product_id", productId);
  }

  const { data: rows, error } = await query.order("created_at", { ascending: false });
  if (error) {
    console.warn("[resolveAdOutcomesBands] query failed:", error.message);
    return bands;
  }

  const recent = (rows || []).filter((r) => ageDays(r.created_at) <= RECENCY_DAYS);
  if (recent.length < AD_COUNT_FLOOR_SMB) return bands;

  const tier = recent.length >= AD_COUNT_FLOOR_TIGHT ? "tight" : "smb";
  const confidence = recent.length >= AD_COUNT_FLOOR_TIGHT ? "high" : "moderate";
  const scopeLabel = productId ? "this product" : "your brand";
  const tierKey = productId ? "tier1_ad_outcomes" : "tier1_brand_aggregate";

  for (const metricSchema of ALL_BAND_METRICS) {
    if (metricSchema.grain !== "per_ad") continue;
    const extractor = METRIC_EXTRACTORS[metricSchema.metric];
    if (!extractor) continue;

    const values = recent
      .map((r) => extractor(r.metrics_at_verdict))
      .filter((v) => v != null && Number.isFinite(v));

    if (values.length < AD_COUNT_FLOOR_SMB) continue;

    bands.set(metricSchema.metric, buildBand({
      metricSchema, values, adCount: values.length,
      tier, confidence, tierKey, scopeLabel,
    }));
  }

  return bands;
}

function buildBand({ metricSchema, values, adCount, tier, confidence, tierKey, scopeLabel }) {
  const sorted = [...values].sort((a, b) => a - b);
  const low = percentile(sorted, 25);
  const high = percentile(sorted, 75);
  const point = mean(values);

  return {
    kind: metricSchema.kind,
    metric: metricSchema.metric,
    display_name: metricSchema.display_name,
    unit: metricSchema.unit,
    low: roundForUnit(low, metricSchema.unit),
    high: roundForUnit(high, metricSchema.unit),
    point: roundForUnit(point, metricSchema.unit),
    source: {
      tier: tierKey,
      tier_label: tierKey === "tier1_ad_outcomes"
        ? "Your past ads for this product"
        : "Your past ads across your brand",
      attribution_text: `${adCount} past ads from ${scopeLabel}`,
      evidence_link: "/home?panel=campaigns",
    },
    confidence,
    data_volume: { ads: adCount },
    requires: metricSchema.requires || [],
    ...(metricSchema.applies_to ? { applies_to: metricSchema.applies_to } : {}),
    _tier: tier, // internal — resolver may use this to compare vs other tiers
  };
}

function percentile(sortedAsc, p) {
  if (sortedAsc.length === 0) return null;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const i = Math.floor((p / 100) * (sortedAsc.length - 1));
  return sortedAsc[i];
}

function mean(arr) {
  if (!arr.length) return null;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function roundForUnit(v, unit) {
  if (v == null) return null;
  if (unit === "count" || unit === "currency_cents") return Math.round(v);
  if (unit === "cost_usd") return Math.round(v * 100) / 100;
  // rate_pct and ratio: 2 decimal places
  return Math.round(v * 100) / 100;
}

function ageDays(iso) {
  return iso ? (Date.now() - new Date(iso).getTime()) / 86_400_000 : Infinity;
}
