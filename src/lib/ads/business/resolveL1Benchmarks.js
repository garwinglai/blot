/**
 * resolveL1Benchmarks — Layer 1 of the v5 benchmark waterfall.
 * Master §6: this product, this account.
 *
 * Reads `products.calibrated_metrics` (point estimates from the current
 * calibration cache) plus `product_learnings` rows for this product
 * (per-campaign actuals, ≤365 days old). Applies the recency × volume gate
 * (≥1 campaign within 90d AND event count ≥ smb CI floor per metric).
 *
 * Returns null when the gate fails — caller falls through to L2.
 *
 * Pure async over a supabase client; no other I/O.
 */

import { passesCiFloor } from "./sampleSizeGates";
import { FINAL_ASSESSMENTS } from "./learningAssessments";

// Source: master §6 recency gate | confidence: HIGH
const RECENCY_DAYS = 90;
// Source: master §6 — L1 needs ≥1 campaign within 90d | confidence: HIGH
const MIN_RECENT_CAMPAIGNS = 1;

const METRIC_KEYS = ["cpa_cents", "cpm_cents", "ctr_pct", "cvr_pct", "hook_rate_pct"];

export async function resolveL1Benchmarks({ supabase, userId, productId, objective } = {}) {
  if (!supabase || !userId || !productId) return null;

  const [{ data: product }, { data: learnings }] = await Promise.all([
    supabase.from("products").select("calibrated_metrics").eq("id", productId).maybeSingle(),
    supabase.from("product_learnings")
      .select("created_at, objective, actual_metrics, total_spend_cents")
      .eq("user_id", userId).eq("product_id", productId)
      // Settled campaigns only — provisional learnings aren't final benchmark data.
      .in("blot_assessment", FINAL_ASSESSMENTS)
      .order("created_at", { ascending: false }),
  ]);

  const matched = (learnings || []).filter((r) => !objective || r.objective === objective);
  const recent = matched.filter((r) => ageDays(r.created_at) <= RECENCY_DAYS);
  if (recent.length < MIN_RECENT_CAMPAIGNS) return null;

  const totalEvents = matched.reduce((s, r) => s + (r.actual_metrics?.conversions || 0), 0);
  const totalImpressions = matched.reduce((s, r) => s + (r.actual_metrics?.impressions || 0), 0);
  const totalClicks = matched.reduce((s, r) => s + (r.actual_metrics?.clicks || 0), 0);

  const cal = product?.calibrated_metrics || {};
  const perMetric = {
    cpa_cents:    metricFromRows("cpa_cents", matched, cal.meta_cpa_cents ?? null, totalEvents),
    cpm_cents:    metricFromRows("cpm_cents", matched, cal.meta_cpm_cents ?? null, totalImpressions),
    ctr_pct:      metricFromRows("ctr_pct",   matched, cal.meta_ctr_pct ?? null,   totalImpressions),
    cvr_pct:      metricFromRows("cvr_pct",   matched, cal.meta_cvr_pct ?? null,   totalClicks),
    hook_rate_pct: metricFromRows("hook_rate_pct", matched, null, totalImpressions),
  };

  return {
    source: "this_product_history",
    layer: "L1",
    layerName: "this_product_history",
    confidence: "high",
    perMetric,
    metrics: collapsePerMetric(perMetric),
    dataVolume: { campaigns: matched.length, events: totalEvents },
    attributionText: `Based on your ${matched.length} past campaign${matched.length === 1 ? "" : "s"} for this product`,
    evidenceLink: `/home?panel=campaigns&productId=${productId}`,
  };
}

function metricFromRows(metric, rows, calibratedPoint, denomCount) {
  const passes = passesCiFloor({ metric, denomCount });
  const values = extractMetric(metric, rows).filter((v) => v != null);
  const point = calibratedPoint ?? mean(values);
  return {
    point,
    p25: values.length >= 3 ? percentile(values, 25) : null,
    p75: values.length >= 3 ? percentile(values, 75) : null,
    dataVolume: { campaigns: values.length, events: denomCount },
    ciClass: passes ? "smb_pass" : "below_floor",
  };
}

function extractMetric(metric, rows) {
  const map = {
    cpa_cents:     (r) => r.actual_metrics?.cpa_cents,
    cpm_cents:     (r) => r.actual_metrics?.cpm_cents,
    ctr_pct:       (r) => r.actual_metrics?.ctr_pct,
    cvr_pct:       (r) => r.actual_metrics?.cvr_pct,
    hook_rate_pct: (r) => r.actual_metrics?.hook_rate_pct,
  };
  return rows.map(map[metric] || (() => null));
}

function collapsePerMetric(perMetric) {
  const out = {};
  for (const k of METRIC_KEYS) out[camelize(k)] = perMetric[k]?.point ?? null;
  return out;
}

function camelize(snake) { return snake.replace(/_([a-z])/g, (_, c) => c.toUpperCase()).replace(/_cents$/, "Cents").replace(/_pct$/, "Pct"); }
function ageDays(iso) { return iso ? (Date.now() - new Date(iso).getTime()) / 86_400_000 : Infinity; }
function mean(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null; }
function percentile(arr, p) { const s = [...arr].sort((a, b) => a - b); const i = Math.floor((p / 100) * (s.length - 1)); return s[i]; }
