/**
 * Build expected_funnel_bands for v5 plan_data.hypothesis.
 *
 * Master §6 + §7: each stage's band (low_pct, high_pct) is the p25/p75
 * spread of whichever waterfall layer answered. Source attribution is a
 * structured object {layer, layer_name, attribution_text, evidence_link}.
 *
 * Phase E rewrite: replaces Phase B's ±20% wireframe envelope with the
 * real per-metric payload from resolveBenchmarks. This file is a thin
 * formatter — band arithmetic lives in computeFunnelBandSpread; layer
 * resolution lives in resolveBenchmarks. Synthetic spread (when only a
 * point estimate is available) downgrades confidence one tier per §7.
 */

import { computeFunnelBandSpread } from "@/lib/ads/business/computeFunnelBandSpread";
import { lookupFunnelBenchmarks } from "@/playbooks/funnelBenchmarkPlaybook";
import { stagesForCreativeMix, STAGE_REQUIRES } from "./funnelTaxonomy.constants";

// Source: master §6 layer → confidence | confidence: HIGH
const LAYER_TO_CONFIDENCE = Object.freeze({
  L1: "high", L2: "high", L3: "high",
  L4: "moderate", L5: "moderate", L6: "moderate",
  L7: "low",
});

// Source: master §6 layer naming | confidence: HIGH
const LEGACY_SOURCE_TO_LAYER = Object.freeze({
  this_product_history:    { layer: "L1", layer_name: "this_product_history" },
  this_brand_history:      { layer: "L2", layer_name: "this_brand_history" },
  blot_platform:           { layer: "L3", layer_name: "blot_platform_exact" },
  platform_exact:          { layer: "L3", layer_name: "blot_platform_exact" },
  blot_platform_relaxed:   { layer: "L4", layer_name: "blot_platform_relaxed" },
  platform_relaxed:        { layer: "L4", layer_name: "blot_platform_relaxed" },
  industry_objective:      { layer: "L5", layer_name: "industry_objective_curated" },
  industry_external:       { layer: "L6", layer_name: "industry_pooled" },
  industry_cross_industry: { layer: "L7", layer_name: "cross_industry_medians" },
});

// Source: master §7 — synthetic spread downgrades confidence one tier | confidence: HIGH
const CONFIDENCE_DOWNGRADE = Object.freeze({ high: "moderate", moderate: "low", low: "low" });

// Source: master §7 — LPV/ATC stages have no platform_benchmarks coverage in
// v1 outside the new funnel-stage rate columns; until aggregator runs after
// Phase E ships, fall back to the funnelBenchmarkPlaybook estimate at L7.
// confidence: HIGH (the deferral itself; the playbook values are LOW).
const FUNNEL_PLAYBOOK_LAYER = { layer: "L7", layer_name: "funnel_playbook_industry_estimate" };

const STAGE_TO_METRIC = Object.freeze({
  click:    { metric: "ctr_pct",      legacyKey: "ctrPct" },
  lpv:      { metric: "lpv_rate_pct", legacyKey: null },
  atc:      { metric: "atc_per_lpv_pct", legacyKey: null },
  purchase: { metric: "purchase_per_atc_pct", legacyKey: "cvrPct" },
});

function resolveLayerMeta(resolved) {
  if (!resolved) return { layer: "L7", layer_name: "no_data", confidence: "low" };
  const explicitLayer = resolved.layer;
  if (explicitLayer && LAYER_TO_CONFIDENCE[explicitLayer]) {
    return {
      layer: explicitLayer,
      layer_name: resolved.layerName || resolved.source || "unknown",
      confidence: resolved.confidence || LAYER_TO_CONFIDENCE[explicitLayer],
    };
  }
  const mapped = LEGACY_SOURCE_TO_LAYER[resolved.source];
  if (mapped) return { ...mapped, confidence: resolved.confidence || LAYER_TO_CONFIDENCE[mapped.layer] };
  return { layer: "L7", layer_name: "unknown", confidence: "low" };
}

function attributionFor(resolved, base) {
  if (resolved?.attributionText) return resolved.attributionText;
  return `Phase E waterfall — ${base.layer_name}`;
}

function unmeasuredBand(stage) {
  return {
    stage, low_pct: null, high_pct: null,
    source: { layer: "L7", layer_name: "no_data", attribution_text: "Awaiting data", evidence_link: null },
    confidence: "low",
    data_volume: {},
    requires: STAGE_REQUIRES[stage] || [],
  };
}

function bandFor(stage, resolved, audienceRole) {
  const map = STAGE_TO_METRIC[stage];
  if (!map) return unmeasuredBand(stage);

  let payload = resolved?.perMetric?.[map.metric];

  // Fallback for LPV/ATC: until platform funnel-rate columns are populated,
  // borrow industry-pooled values from the funnelBenchmarkPlaybook (L7).
  let layerMeta = resolveLayerMeta(resolved);
  if (!payload?.point && (stage === "lpv" || stage === "atc")) {
    const pb = lookupFunnelBenchmarks(resolved?.industry || null);
    const pbValue = stage === "lpv" ? pb?.lpv_rate_pct : pb?.atc_rate_pct;
    if (pbValue != null) {
      payload = { point: pbValue, p25: null, p75: null };
      layerMeta = { ...FUNNEL_PLAYBOOK_LAYER, confidence: "low" };
    }
  }

  // Last-resort legacy compat: top-level ctrPct / cvrPct from old return shape.
  if (!payload?.point && map.legacyKey) {
    const v = resolved?.[map.legacyKey];
    if (typeof v === "number" && Number.isFinite(v)) payload = { point: v, p25: null, p75: null };
  }

  if (!payload?.point && payload?.p25 == null) return unmeasuredBand(stage);

  const spread = computeFunnelBandSpread(payload);
  const confidence = spread.synthetic
    ? CONFIDENCE_DOWNGRADE[layerMeta.confidence] || "low"
    : layerMeta.confidence;

  return {
    stage,
    low_pct: spread.low_pct,
    high_pct: spread.high_pct,
    source: {
      layer: layerMeta.layer,
      layer_name: layerMeta.layer_name,
      attribution_text: attributionFor(resolved, layerMeta) + (audienceRole ? ` (${audienceRole})` : ""),
      evidence_link: resolved?.evidenceLink || null,
    },
    confidence,
    data_volume: resolved?.dataVolume || payload?.dataVolume || {},
    requires: STAGE_REQUIRES[stage] || [],
  };
}

/**
 * @param {Object} args
 * @param {Object} [args.resolvedBenchmarks] - Output of resolveBenchmarks
 * @param {string} [args.industry] - Pass-through for L7 fallback lookup
 * @param {"video"|"static_only"|"mixed"} [args.creativeMix="mixed"]
 * @param {"prospecting"|"retention"|"all"} [args.audienceRole] - Tags attribution
 * @returns {Array<{ stage, low_pct, high_pct, source, confidence, data_volume, requires }>}
 */
export function buildExpectedFunnelBands({
  resolvedBenchmarks = null,
  industry = null,
  creativeMix = "mixed",
  audienceRole = null,
} = {}) {
  const stages = stagesForCreativeMix(creativeMix);
  // Inject industry into resolved so the LPV/ATC L7 fallback can read it.
  const resolved = resolvedBenchmarks ? { ...resolvedBenchmarks, industry: resolvedBenchmarks.industry || industry } : null;

  return stages.map((stage) => {
    if (stage === "impression" || stage === "hook") return unmeasuredBand(stage);
    return bandFor(stage, resolved, audienceRole);
  });
}
