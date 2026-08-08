/**
 * resolveProductLearningsBands — Tier 1b of the 3-tier band cascade.
 *
 * Reads `product_learnings` filtered to (userId, productId) or (userId) for
 * brand-wide fallback, then computes P25/P75 bands across past campaigns for
 * per-campaign metrics.
 *
 * Grain: per-campaign. Each row is one finished campaign's rollup.
 *
 * Sample-size gate: campaign count.
 *   - ≥1 recent campaign (90d) → "smb" tier ("directional")
 *   - ≥3 recent campaigns       → "tight" tier ("confident")
 *
 * Recency gate: 90 days for the threshold check; 365-day lookback for value
 * aggregation. Matches existing L1/L2 conventions.
 *
 * Captured today (per writeProductLearnings.js → actual_metrics JSONB):
 *   cpa_cents, cpm_cents, ctr_pct, cvr_pct, hook_rate_pct, impressions, clicks,
 *   conversions, spend_cents, roas (where available)
 *
 * Unavailable today (returns null → resolver falls through):
 *   hold_rate (not currently captured in campaign rollup)
 *   lpv, atc, ic counts as separate fields (cvr_pct is the only conversion rate)
 *   ic_per_atc, purchase_per_ic (mid-funnel rates)
 *
 * AOV is handled separately by the resolver (combines product price + cohort
 * variance from products + cohort data, not just product_learnings).
 */

import { EVERY_BAND_METRIC } from "@/lib/ads/plan/v5/funnelTaxonomy.constants";
import { FINAL_ASSESSMENTS } from "./learningAssessments";
import { normalizeObjectiveKey } from "./objectiveKey";

// Source: matches L1/L2 conventions (master §6) | confidence: HIGH
const RECENCY_DAYS_THRESHOLD = 90;
const LOOKBACK_DAYS = 365;
const CAMPAIGN_FLOOR_SMB = 1;
const CAMPAIGN_FLOOR_TIGHT = 3;

// Per-metric extractors for actual_metrics JSONB. Map our unified-band metric
// to the field in product_learnings.actual_metrics. Returns null when not
// captured.
const METRIC_EXTRACTORS = Object.freeze({
  // CVR (purchase/click) is the historical "purchase rate" available at
  // campaign-rollup grain. The unified-bands "purchase" stage metric is
  // purchase rate, so this is the right field.
  purchase: (m) => m?.cvr_pct ?? null,
  roas:     (m) => m?.roas ?? null,

  // Signup funnel: `cvr_pct` is conversion-per-click against whatever the
  // campaign's optimization event was, so on a past LEADS campaign it IS the
  // signup rate. Rows are already filtered to the matching objective by
  // normalizeObjectiveKey above, which is what keeps a Sales campaign's
  // purchase rate from leaking in here as a signup rate.
  signup: (m) => m?.cvr_pct ?? null,

  // Not captured at campaign-rollup grain today.
  ic_per_atc:           () => null,
  purchase_per_ic:      () => null,
  paid:                 () => null, // lands outside the attribution window
  signup_to_paid:       () => null, // needs CAPI + billing join, not rollup data
  ltv:                  () => null, // owner-stated business input, see resolver
  margin_adjusted_roas: () => null, // computed from roas × margin in resolver
  impression:           () => null, // projection from budget × duration / CPM, computed in resolver
});

/**
 * @param {Object} args
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} [args.productId] — When omitted, brand-wide scope.
 * @param {string} [args.objective] — Optional filter (e.g. "OUTCOME_SALES").
 * @returns {Promise<Map<string, Object>>} Map of metric_name → band entry.
 */
export async function resolveProductLearningsBands({ supabase, userId, productId, objective } = {}) {
  const bands = new Map();
  if (!supabase || !userId) return bands;

  // Bands are P25/P75 across SETTLED campaigns only — a provisional (still-running)
  // learning isn't final data and would smear the spread.
  let query = supabase.from("product_learnings")
    .select("created_at, objective, actual_metrics")
    .eq("user_id", userId)
    .in("blot_assessment", FINAL_ASSESSMENTS);

  if (productId) query = query.eq("product_id", productId);

  const { data: rows, error } = await query.order("created_at", { ascending: false });
  if (error) {
    console.warn("[resolveProductLearningsBands] query failed:", error.message);
    return bands;
  }

  // STRICT same-objective (normalized so "OUTCOME_SALES" matches a stored
  // "Sales"/"SALES", and never matches "Lead Generation"). A Lead campaign's
  // CTR/CVR are form-fill rates, not purchase rates — feeding them into a Sales
  // funnel band would badly inflate the projection. When the objective is known
  // and nothing matches, no product-learnings bands are produced and the caller
  // falls through to the funnel; only an unknown objective uses all rows.
  const wantKey = normalizeObjectiveKey(objective);
  const matched = (rows || []).filter((r) => !wantKey || normalizeObjectiveKey(r.objective) === wantKey);
  const withinLookback = matched.filter((r) => ageDays(r.created_at) <= LOOKBACK_DAYS);
  const recent = matched.filter((r) => ageDays(r.created_at) <= RECENCY_DAYS_THRESHOLD);

  if (recent.length < CAMPAIGN_FLOOR_SMB) return bands;

  const confidence = withinLookback.length >= CAMPAIGN_FLOOR_TIGHT ? "high" : "moderate";
  const scopeLabel = productId ? "this product" : "your brand";
  const tierKey = productId ? "tier1_product_learnings" : "tier1_brand_aggregate";

  for (const metricSchema of EVERY_BAND_METRIC) {
    if (metricSchema.grain !== "per_campaign") continue;
    const extractor = METRIC_EXTRACTORS[metricSchema.metric];
    if (!extractor) continue;

    const values = withinLookback
      .map((r) => extractor(r.actual_metrics))
      .filter((v) => v != null && Number.isFinite(v));

    if (values.length < CAMPAIGN_FLOOR_SMB) continue;

    bands.set(metricSchema.metric, buildBand({
      metricSchema, values, campaignCount: values.length,
      confidence, tierKey, scopeLabel,
    }));
  }

  return bands;
}

function buildBand({ metricSchema, values, campaignCount, confidence, tierKey, scopeLabel }) {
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
      tier_label: tierKey === "tier1_product_learnings"
        ? "Your past campaigns for this product"
        : "Your past campaigns across your brand",
      attribution_text: `${campaignCount} past campaign${campaignCount === 1 ? "" : "s"} from ${scopeLabel}`,
      evidence_link: productIdFromScope(scopeLabel),
    },
    confidence,
    data_volume: { campaigns: campaignCount },
    requires: metricSchema.requires || [],
    ...(metricSchema.applies_to ? { applies_to: metricSchema.applies_to } : {}),
  };
}

function productIdFromScope(scopeLabel) {
  return scopeLabel === "this product" ? "/home?panel=campaigns" : "/home?panel=campaigns";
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
  return Math.round(v * 100) / 100;
}

function ageDays(iso) {
  return iso ? (Date.now() - new Date(iso).getTime()) / 86_400_000 : Infinity;
}
