/**
 * resolveL2Benchmarks — Layer 2 of the v5 benchmark waterfall.
 * Master §6: this brand, all products.
 *
 * Reads `product_learnings` aggregate (across ALL products for this user/brand)
 * and applies the same recency × volume gate as L1.
 *
 * Brand-driven metrics ONLY (master §6 verbatim):
 *   - hook_rate_pct, ctr_pct, cpm_cents
 *
 * Product-driven metrics are explicitly skipped — caller must NOT receive
 * cvr_pct, atc_per_lpv_pct, purchase_per_atc_pct from L2.
 *
 * Returns null when the gate fails — caller falls through to L3.
 *
 * Per master §19: branding.learning_signals is deprecated. L2 reads from
 * product_learnings aggregate, not from the deprecated brand column.
 */

import { passesCiFloor } from "./sampleSizeGates";
import { FINAL_ASSESSMENTS } from "./learningAssessments";

// Source: master §6 recency gate | confidence: HIGH
const RECENCY_DAYS = 90;
// Source: master §6 — L2 needs ≥1 campaign within 90d | confidence: HIGH
const MIN_RECENT_CAMPAIGNS = 1;

// Source: master §6 — "L2 only applies to brand-driven metrics" | confidence: HIGH
const BRAND_DRIVEN_METRICS = Object.freeze(["cpm_cents", "ctr_pct", "hook_rate_pct"]);

export async function resolveL2Benchmarks({ supabase, userId, objective } = {}) {
  if (!supabase || !userId) return null;

  const { data: learnings } = await supabase
    .from("product_learnings")
    .select("created_at, objective, actual_metrics")
    .eq("user_id", userId)
    // Settled campaigns only — provisional learnings aren't final benchmark data.
    .in("blot_assessment", FINAL_ASSESSMENTS)
    .order("created_at", { ascending: false });

  const matched = (learnings || []).filter((r) => !objective || r.objective === objective);
  const recent = matched.filter((r) => ageDays(r.created_at) <= RECENCY_DAYS);
  if (recent.length < MIN_RECENT_CAMPAIGNS) return null;

  const totalImpressions = matched.reduce((s, r) => s + (r.actual_metrics?.impressions || 0), 0);
  const totalEvents = matched.reduce((s, r) => s + (r.actual_metrics?.conversions || 0), 0);

  const perMetric = {};
  for (const metric of BRAND_DRIVEN_METRICS) {
    perMetric[metric] = metricFromRows(metric, matched, totalImpressions);
  }

  return {
    source: "this_brand_history",
    layer: "L2",
    layerName: "this_brand_history",
    confidence: "high",
    perMetric,
    metrics: { cpmCents: perMetric.cpm_cents.point, ctrPct: perMetric.ctr_pct.point, hookRatePct: perMetric.hook_rate_pct.point },
    dataVolume: { campaigns: matched.length, events: totalEvents },
    attributionText: `Based on ${matched.length} past campaign${matched.length === 1 ? "" : "s"} across your brand`,
    evidenceLink: `/home?panel=campaigns`,
  };
}

function metricFromRows(metric, rows, denomCount) {
  const passes = passesCiFloor({ metric, denomCount });
  const values = rows.map((r) => r.actual_metrics?.[metric]).filter((v) => v != null);
  return {
    point: mean(values),
    p25: values.length >= 3 ? percentile(values, 25) : null,
    p75: values.length >= 3 ? percentile(values, 75) : null,
    dataVolume: { campaigns: values.length, events: denomCount },
    ciClass: passes ? "smb_pass" : "below_floor",
  };
}

function ageDays(iso) { return iso ? (Date.now() - new Date(iso).getTime()) / 86_400_000 : Infinity; }
function mean(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null; }
function percentile(arr, p) { const s = [...arr].sort((a, b) => a - b); const i = Math.floor((p / 100) * (s.length - 1)); return s[i]; }
