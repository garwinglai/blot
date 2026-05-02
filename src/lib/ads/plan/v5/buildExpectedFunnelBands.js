/**
 * Build expected_funnel_bands for v5 plan_data.hypothesis.
 *
 * Master §6 + §7: each stage's band is the p25/p75 spread of whichever
 * waterfall layer answered. v2 (2026-05-01) replaces the unsourced v1
 * mid-funnel estimates with the cited 2026 playbook + multiplier system:
 *
 *   - Impression row: count range from CPM band × spend (was: blank)
 *   - Hook row: cross-industry hook rate (creative-driven, not industry) (was: blank)
 *   - Click/LPV/ATC/Purchase rows: industry × audience-role × AOV-bracket × season
 *
 * Confidence is the floor of all stacked layers (lowest wins).
 *
 * Source attribution stays a structured object {layer, layer_name, attribution_text, evidence_link}.
 */

import { computeFunnelBandSpread } from "@/lib/ads/business/computeFunnelBandSpread";
import { getAverageSeasonalityForRange } from "@/lib/ads/business/seasonality";
import {
  CROSS_INDUSTRY_BASELINE,
  FUNNEL_BENCHMARKS,
  HOOK_RATE_BENCHMARKS,
  AUDIENCE_ROLE_MULTIPLIERS,
  AOV_BRACKET_MULTIPLIERS,
  SEASON_MULTIPLIERS,
} from "@/playbooks/funnelBenchmarkPlaybook";
import { stagesForCreativeMix, STAGE_REQUIRES } from "./funnelTaxonomy.constants";

// Source: master §6 layer → confidence | confidence: HIGH
const LAYER_TO_CONFIDENCE = Object.freeze({
  L1: "high", L2: "high", L3: "high",
  L4: "moderate", L5: "moderate", L6: "moderate",
  L7: "low",
});
const CONFIDENCE_RANK = Object.freeze({ high: 3, moderate: 2, low: 1 });
const SOURCE_TO_LAYER = Object.freeze({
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

const STATIC_PER_INDUSTRY_RATE_METRICS = ["ctr_outbound_pct"];

function aovBracketFromCents(aovCents) {
  if (!Number.isFinite(aovCents) || aovCents <= 0) return "MID";
  const aovDollars = aovCents / 100;
  if (aovDollars < 30) return "LOW";
  if (aovDollars > 100) return "HIGH";
  return "MID";
}

function lowestConfidence(...labels) {
  const valid = labels.filter((c) => CONFIDENCE_RANK[c] != null);
  if (valid.length === 0) return "low";
  return valid.reduce((acc, c) => (CONFIDENCE_RANK[c] < CONFIDENCE_RANK[acc] ? c : acc));
}

function multiplierFor({ aovBracket, audienceRole, multiplierKey }) {
  const a = AUDIENCE_ROLE_MULTIPLIERS[audienceRole || "prospecting"] || AUDIENCE_ROLE_MULTIPLIERS.prospecting;
  const o = AOV_BRACKET_MULTIPLIERS[aovBracket] || AOV_BRACKET_MULTIPLIERS.MID;
  const aMult = a[multiplierKey] ?? 1;
  const oMult = o[multiplierKey] ?? 1;
  return {
    factor: aMult * oMult,
    confidence: lowestConfidence(a.confidence, o.confidence),
  };
}

function unmeasuredBand(stage, reason = "Awaiting data") {
  return {
    stage, low_pct: null, high_pct: null,
    source: { layer: "L7", layer_name: "no_data", attribution_text: reason, evidence_link: null },
    confidence: "low",
    data_volume: {},
    requires: STAGE_REQUIRES[stage] || [],
  };
}

function impressionBand({ industry, dailyBudgetCents, durationDays, launchDate }) {
  const horizonDays = durationDays || 7;
  const horizonSpendCents = (dailyBudgetCents || 0) * horizonDays;
  if (horizonSpendCents <= 0) return unmeasuredBand("impression", "Set a budget to project impressions");

  const industryEntry = industry ? FUNNEL_BENCHMARKS[industry] : null;
  const cpmEntry = industryEntry?.cpm_usd || CROSS_INDUSTRY_BASELINE.cpm_usd;

  // Forward-projecting: day-weighted average across the run window so a
  // campaign that crosses Oct→Nov gets the right blended multiplier.
  const { multiplier: seasonMult, perMonth } = getAverageSeasonalityForRange({
    startDate: launchDate, durationDays: horizonDays,
  });

  const cpmLow = cpmEntry.p25 * seasonMult;
  const cpmHigh = cpmEntry.p75 * seasonMult;

  // CPM is per-thousand impressions; cents → dollars / CPM × 1000
  const lowImp = Math.round((horizonSpendCents / 100 / cpmHigh) * 1000);
  const highImp = Math.round((horizonSpendCents / 100 / cpmLow) * 1000);

  const layer = industryEntry ? "L6" : "L7";
  const layerName = industryEntry ? "industry_pooled" : "cross_industry_medians";
  const months = Object.keys(perMonth).map((k) => k.toUpperCase()).join("/");
  const seasonNote = seasonMult !== 1 && months
    ? ` · ${months} CPM seasonality applied (×${seasonMult.toFixed(2)})`
    : "";
  return {
    stage: "impression",
    low_pct: null, high_pct: null,
    low_count: lowImp,
    high_count: highImp,
    value_kind: "count",
    source: {
      layer, layer_name: layerName,
      attribution_text: `2026 ${industry || "cross-industry"} CPM $${cpmEntry.p25.toFixed(2)}–$${cpmEntry.p75.toFixed(2)}${seasonNote}`,
      evidence_link: null,
    },
    confidence: lowestConfidence(cpmEntry.confidence, SEASON_MULTIPLIERS.confidence),
    data_volume: {},
    requires: [],
  };
}

function hookBand() {
  const base = HOOK_RATE_BENCHMARKS.cross_industry;
  return {
    stage: "hook",
    low_pct: base.p25,
    high_pct: base.p75,
    source: {
      layer: "L7",
      layer_name: "cross_industry_hook_rate",
      attribution_text: "Cross-industry 3-sec view rate (creative-driven, not industry-conditioned)",
      evidence_link: null,
    },
    confidence: base.confidence,
    data_volume: {},
    requires: STAGE_REQUIRES.hook || [],
  };
}

// Resolve a single rate stage. Prefer L1-L6 from the resolved waterfall when
// it answered for a brand-driven metric; otherwise fall back to L7 industry
// playbook + multipliers.
function rateBand({ stage, metricKey, resolvedBenchmarks, industry, audienceRole, aovBracket }) {
  // Prefer waterfall L1-L6 when it surfaced this metric (ctr/cvr/cpm only —
  // mid-funnel never hits the waterfall in v1).
  const waterfallSourceKey = resolvedBenchmarks?.source;
  const waterfallLayer = waterfallSourceKey ? SOURCE_TO_LAYER[waterfallSourceKey] : null;
  const waterfallPayload = resolvedBenchmarks?.perMetric?.[playbookMetricToWaterfallMetric(metricKey)];
  if (waterfallLayer && waterfallLayer.layer !== "L7" && waterfallPayload?.point != null) {
    const spread = computeFunnelBandSpread(waterfallPayload);
    const baseAttribution = resolvedBenchmarks?.attributionText || `Based on ${waterfallLayer.layer_name}`;
    const roleSuffix = audienceRole ? ` · ${audienceRole} audience` : "";
    return {
      stage,
      low_pct: spread.low_pct, high_pct: spread.high_pct,
      source: {
        layer: waterfallLayer.layer,
        layer_name: waterfallLayer.layer_name,
        attribution_text: `${baseAttribution}${roleSuffix}`,
        evidence_link: resolvedBenchmarks?.evidenceLink || null,
      },
      confidence: spread.synthetic
        ? downgradeConfidence(LAYER_TO_CONFIDENCE[waterfallLayer.layer])
        : LAYER_TO_CONFIDENCE[waterfallLayer.layer],
      data_volume: resolvedBenchmarks?.dataVolume || {},
      requires: STAGE_REQUIRES[stage] || [],
    };
  }

  // L7 fallback: 2026 playbook industry value (when available) + multipliers.
  const industryEntry = industry ? FUNNEL_BENCHMARKS[industry] : null;
  const isStaticPerIndustry = STATIC_PER_INDUSTRY_RATE_METRICS.includes(metricKey);
  const baseEntry = isStaticPerIndustry
    ? (industryEntry?.[metricKey] || CROSS_INDUSTRY_BASELINE[metricKey])
    : CROSS_INDUSTRY_BASELINE[metricKey];
  if (!baseEntry) return unmeasuredBand(stage);

  const multKey = METRIC_TO_MULTIPLIER_KEY[metricKey];
  const { factor, confidence: multConfidence } = multKey
    ? multiplierFor({ aovBracket, audienceRole, multiplierKey: multKey })
    : { factor: 1, confidence: "high" };

  const layer = industryEntry?.[metricKey] ? "L6" : "L7";
  const layerName = industryEntry?.[metricKey] ? "industry_pooled" : "cross_industry_medians";
  // Per master §6 + §7: L7 is "limited confidence" by definition, regardless
  // of how well-sourced the blended cross-industry value is. Cap to layer ceiling.
  const layerCeiling = LAYER_TO_CONFIDENCE[layer];
  return {
    stage,
    low_pct: round2(baseEntry.p25 * factor),
    high_pct: round2(baseEntry.p75 * factor),
    source: {
      layer, layer_name: layerName,
      attribution_text: attributionFor({ metricKey, industry, audienceRole, aovBracket, baseLayer: layerName }),
      evidence_link: null,
    },
    confidence: lowestConfidence(baseEntry.confidence, multConfidence, layerCeiling),
    data_volume: {},
    requires: STAGE_REQUIRES[stage] || [],
  };
}

function attributionFor({ metricKey, industry, audienceRole, aovBracket, baseLayer }) {
  const parts = [];
  if (baseLayer === "industry_pooled") parts.push(`2026 ${industry} ${friendlyMetric(metricKey)}`);
  else parts.push(`2026 cross-industry ${friendlyMetric(metricKey)}`);
  if (audienceRole) parts.push(`${audienceRole} audience`);
  if (aovBracket && aovBracket !== "MID") parts.push(`${aovBracket} AOV`);
  return parts.join(" · ");
}

function friendlyMetric(metricKey) {
  return ({
    ctr_outbound_pct: "outbound CTR",
    lpv_per_click_pct: "LPV rate",
    atc_per_lpv_pct: "ATC rate",
    purchase_per_atc_pct: "purchase/ATC rate",
    cvr_purchase_per_click_pct: "CVR",
  })[metricKey] || metricKey;
}

function playbookMetricToWaterfallMetric(metricKey) {
  return ({
    ctr_outbound_pct: "ctr_pct",
    lpv_per_click_pct: "lpv_rate_pct",
    atc_per_lpv_pct: "atc_per_lpv_pct",
    purchase_per_atc_pct: "purchase_per_atc_pct",
  })[metricKey] || metricKey;
}

const STAGE_TO_PLAYBOOK_METRIC = Object.freeze({
  click:    "ctr_outbound_pct",
  lpv:      "lpv_per_click_pct",
  atc:      "atc_per_lpv_pct",
  purchase: "purchase_per_atc_pct",
});

const METRIC_TO_MULTIPLIER_KEY = Object.freeze({
  ctr_outbound_pct: "ctr",
  cvr_purchase_per_click_pct: "cvr",
  atc_per_lpv_pct: "atc_per_lpv",
  purchase_per_atc_pct: "purchase_per_atc",
});

function downgradeConfidence(c) {
  return ({ high: "moderate", moderate: "low", low: "low" })[c] || "low";
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

/**
 * @param {Object} args
 * @param {Object} [args.resolvedBenchmarks] - Output of resolveBenchmarks
 * @param {string} [args.industry] - For L6/L7 playbook lookup
 * @param {"video"|"static_only"|"mixed"} [args.creativeMix="mixed"]
 * @param {"prospecting"|"lookalike"|"retargeting"} [args.audienceRole="prospecting"]
 * @param {number} [args.aovCents] - Used for AOV bracket multiplier
 * @param {number} [args.dailyBudgetCents] - For Impressions count math
 * @param {number} [args.durationDays] - For Impressions count math
 * @param {string|Date} [args.launchDate] - Campaign start (ISO string or Date); defaults to now
 * @returns {Array<{ stage, low_pct, high_pct, low_count?, high_count?, value_kind?, source, confidence, data_volume, requires }>}
 */
export function buildExpectedFunnelBands({
  resolvedBenchmarks = null,
  industry = null,
  creativeMix = "mixed",
  audienceRole = null,
  aovCents = null,
  dailyBudgetCents = null,
  durationDays = null,
  launchDate = new Date().toISOString(),
} = {}) {
  const stages = stagesForCreativeMix(creativeMix);
  const aovBracket = aovBracketFromCents(aovCents);
  const resolved = resolvedBenchmarks
    ? { ...resolvedBenchmarks, industry: resolvedBenchmarks.industry || industry }
    : null;

  return stages.map((stage) => {
    if (stage === "impression") {
      return impressionBand({ industry, dailyBudgetCents, durationDays, launchDate });
    }
    if (stage === "hook") return hookBand();
    const metricKey = STAGE_TO_PLAYBOOK_METRIC[stage];
    if (!metricKey) return unmeasuredBand(stage);
    return rateBand({
      stage, metricKey,
      resolvedBenchmarks: resolved, industry, audienceRole, aovBracket,
    });
  });
}
