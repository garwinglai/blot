/**
 * Build expected_funnel_bands for v5 plan_data.hypothesis.
 *
 * Master Section 7: each stage's band (low_pct, high_pct) computed from
 * waterfall p25/p75 spread; source attribution structured.
 *
 * Phase B = SKELETON. Uses existing L3-L7 only (resolveBenchmarks output +
 * funnelBenchmarkPlaybook). L1/L2 ship in Phase E. Spread is a wireframe
 * ±20% envelope; Phase E replaces it with real p25/p75.
 */

import { lookupFunnelBenchmarks } from "@/playbooks/funnelBenchmarkPlaybook";
import { stagesForCreativeMix, STAGE_REQUIRES } from "./funnelTaxonomy.constants";

// Source: master Section 6 layer→confidence | confidence: HIGH
const LAYER_MAP = Object.freeze({
  platform_exact:          { layer: "L3", layer_name: "blot_platform_exact",        confidence: "high" },
  platform_relaxed:        { layer: "L4", layer_name: "blot_platform_relaxed",      confidence: "moderate" },
  industry_objective:      { layer: "L5", layer_name: "industry_objective_curated", confidence: "moderate" },
  industry_external:       { layer: "L6", layer_name: "industry_pooled",            confidence: "moderate" },
  industry_cross_industry: { layer: "L7", layer_name: "cross_industry_medians",     confidence: "low" },
});

// Source: Phase B wireframe envelope; Phase E uses real p25/p75 | confidence: LOW
const SPREAD = 0.2;

function buildBand(stage, point, sourceKey, confidenceOverride) {
  const m = LAYER_MAP[sourceKey] || LAYER_MAP.industry_cross_industry;
  const ok = typeof point === "number" && Number.isFinite(point);
  return {
    stage,
    low_pct:  ok ? +(Math.max(0, point * (1 - SPREAD))).toFixed(2) : null,
    high_pct: ok ? +(point * (1 + SPREAD)).toFixed(2) : null,
    source: {
      layer: m.layer,
      layer_name: m.layer_name,
      attribution_text: `Phase B skeleton — ${m.layer_name}`,
      evidence_link: null,
    },
    confidence: confidenceOverride || m.confidence,
    data_volume: {},
    requires: STAGE_REQUIRES[stage] || [],
  };
}

function unmeasured(stage) {
  return {
    stage, low_pct: null, high_pct: null,
    source: { layer: "L7", layer_name: "no_skeleton_data", attribution_text: "Awaiting L1/L2 in Phase E", evidence_link: null },
    confidence: "low", data_volume: {}, requires: STAGE_REQUIRES[stage] || [],
  };
}

export function buildExpectedFunnelBands({ resolvedBenchmarks = null, industry = null, creativeMix = "mixed" } = {}) {
  const stages = stagesForCreativeMix(creativeMix);
  const srcKey = resolvedBenchmarks?.source || "industry_cross_industry";
  const ctrPct = resolvedBenchmarks?.ctrPct ?? null;
  const cvrPct = resolvedBenchmarks?.cvrPct ?? null;
  const f = lookupFunnelBenchmarks(industry);

  return stages.map((stage) => {
    if (stage === "impression" || stage === "hook") return unmeasured(stage);
    if (stage === "click")    return buildBand(stage, ctrPct, srcKey);
    if (stage === "lpv")      return buildBand(stage, f?.lpv_rate_pct ?? null, "industry_external", "low");
    if (stage === "atc")      return buildBand(stage, f?.atc_rate_pct ?? null, "industry_external", "low");
    if (stage === "purchase") return buildBand(stage, f?.purchase_rate_pct ?? cvrPct, srcKey);
    return unmeasured(stage);
  });
}
