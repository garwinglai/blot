/**
 * Build hypothesis for v5 plan_data.
 *
 * Master Section 3: hypothesis = bet (LLM cosmetic, merged later) +
 * target_cpa_band + expected_funnel_bands + profitability_verdict +
 * expected_unit_economics.
 *
 * Pure composition over existing computeTargetCpa, computeProfitabilityCheck,
 * and buildExpectedFunnelBands. The LLM-supplied `bet` string is merged into
 * the result by the caller (proposePlanDocument tool).
 *
 * Phase B target_cpa_band uses ±20% wireframe spread; Phase E pulls real
 * attribution_text from the resolved waterfall layer. Bayesian blending of
 * the target_cpa point estimate stays a future enhancement.
 */

import { computeTargetCpa } from "@/lib/ads/business/computeTargetCpa";
import { computeProfitabilityCheck } from "@/lib/ads/business/profitabilityCheck";
import { buildExpectedFunnelBands } from "./buildExpectedFunnelBands";
import { describeSeasonality } from "@/lib/ads/business/seasonality";

// Source: Phase B wireframe spread; component-level Bayesian blending lives
// in rollupMetricsFromCampaigns.blendMetric (CPM/CTR upper-funnel) | confidence: LOW
const TARGET_CPA_SPREAD = 0.2;

// Source: master §6 source layer→confidence | confidence: HIGH
const SOURCE_LAYER = {
  this_product_history:    { layer: "L1", layer_name: "this_product_history" },
  this_brand_history:      { layer: "L2", layer_name: "this_brand_history" },
  blot_platform:           { layer: "L3", layer_name: "blot_platform_exact" },
  platform_exact:          { layer: "L3", layer_name: "blot_platform_exact" },
  blot_platform_relaxed:   { layer: "L4", layer_name: "blot_platform_relaxed" },
  platform_relaxed:        { layer: "L4", layer_name: "blot_platform_relaxed" },
  industry_objective:      { layer: "L5", layer_name: "industry_objective_curated" },
  industry_external:       { layer: "L6", layer_name: "industry_pooled" },
  industry_cross_industry: { layer: "L7", layer_name: "cross_industry_medians" },
};
const VERDICT_STATE = { green: "strong", amber: "tight", red: "weak" };

function profitabilityVerdict(p) {
  if (!p) return { state: "weak", expected_roas: null, break_even_roas: null, gap_pct: null, reasoning: "Insufficient inputs to project profitability.", alternatives: [] };
  return { state: VERDICT_STATE[p.verdict] || "tight", expected_roas: p.projectedRoas, break_even_roas: p.breakEvenRoas, gap_pct: p.gapPct, reasoning: "", alternatives: p.alternatives || [] };
}

export function buildHypothesis({
  aovCents = null, marginPercent = null,
  cpmCents = null, ctrPct = null, cvrPct = null,
  dailyBudgetCents = null, durationDays = null,
  resolvedBenchmarks = null, industry = null, creativeMix = "mixed",
  audienceRole = "prospecting",
  launchDate = new Date().toISOString(),
} = {}) {
  const targetCpaCents = computeTargetCpa(aovCents, marginPercent);
  const sourceKey = resolvedBenchmarks?.source || "industry_cross_industry";
  const layer = SOURCE_LAYER[sourceKey] || SOURCE_LAYER.industry_cross_industry;
  // Prefer the resolver-provided attribution_text (Phase E real waterfall
  // wording per master §6); fall back to a deterministic layer label only
  // when the resolver didn't surface one.
  const attributionText = resolvedBenchmarks?.attributionText || `Based on ${layer.layer_name}`;
  const evidenceLink = resolvedBenchmarks?.evidenceLink || null;
  const dataVolume = resolvedBenchmarks?.dataVolume || { campaigns: resolvedBenchmarks?.campaignCount ?? 0, events: 0 };

  const target_cpa_band = {
    low_cents: targetCpaCents > 0 ? Math.floor(targetCpaCents * (1 - TARGET_CPA_SPREAD)) : 0,
    high_cents: targetCpaCents > 0 ? Math.ceil(targetCpaCents * (1 + TARGET_CPA_SPREAD)) : 0,
    point_estimate_cents: targetCpaCents,
    source: { layer: layer.layer, layer_name: layer.layer_name, attribution_text: attributionText, evidence_link: evidenceLink },
    confidence: resolvedBenchmarks?.confidence || "low",
    data_volume: dataVolume,
  };

  const profitability = computeProfitabilityCheck({ aovCents, marginPercent, cpmCents, ctrPct, cvrPct, dailyBudgetCents, durationDays, launchDate });
  const expected_funnel_bands = buildExpectedFunnelBands({
    resolvedBenchmarks, industry, creativeMix,
    audienceRole, aovCents, dailyBudgetCents, durationDays, launchDate,
  });
  const seasonality_note = describeSeasonality({ startDate: launchDate, durationDays });

  const grossPerSale = aovCents && marginPercent ? Math.round(aovCents * (marginPercent / 100)) : 0;
  const expected_unit_economics = {
    aov_cents: aovCents || 0,
    margin_percent: marginPercent || 0,
    gross_per_sale_cents: grossPerSale,
    target_cpa_cents: targetCpaCents,
    expected_profit_per_sale_cents: grossPerSale - targetCpaCents,
    ltv_cents: null,
    ltv_to_cac_ratio: null,
    cohort_data_available: false,
  };

  return {
    bet: "", // LLM cosmetic merged by proposePlanDocument
    target_cpa_band,
    expected_funnel_bands,
    profitability_verdict: profitabilityVerdict(profitability),
    expected_unit_economics,
    launch_date: launchDate,
    seasonality_note,
  };
}
