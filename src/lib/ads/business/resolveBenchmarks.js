/**
 * 7-layer benchmark resolution per master §6.
 *
 * L1: this product, this account (resolveL1Benchmarks)
 * L2: this brand, all products — brand-driven metrics only (resolveL2Benchmarks)
 * L3: platform_benchmarks exact bucket (10+ campaigns)
 * L4: platform_benchmarks relaxed bucket (5+ campaigns, progressive relaxation)
 * L5: industry × objective curated 2025/26 (industryObjectiveBenchmarks)
 * L6: industry pooled (industryBenchmarks)
 * L7: cross-industry medians (benchmarks)
 *
 * Phase E §25 wire-map note: this dispatcher prepends L1/L2 ahead of the
 * existing L3-L7 cascade. The legacy `source` strings ("blot_platform",
 * "blot_platform_relaxed", "industry_objective", "industry_external",
 * "industry_cross_industry") stay for backward compat; new layer fields
 * (`layer`, `layerName`, `dataVolume`) are additive.
 */

import { lookupIndustryBenchmarks, lookupBenchmark } from "@/playbooks/industryBenchmarks";
import { BENCHMARKS } from "@/playbooks/benchmarks";
import { inferBusinessModel } from "@/playbooks/businessModelMap";
import { resolveL1Benchmarks } from "./resolveL1Benchmarks";
import { resolveL2Benchmarks } from "./resolveL2Benchmarks";
import { hasUserLearnings, hasPlatformBenchmarks } from "./benchmarkReadiness";

// ── Bracket helpers ─────────────────────────────────────────────────────────

/** AOV brackets in cents. Thresholds: $25, $75, $200. */
const AOV_THRESHOLDS = [2500, 7500, 20000];
const AOV_LABELS = ["0_25", "25_75", "75_200", "200_plus"];

/** Daily budget brackets in cents. Thresholds: $15, $50, $150. */
const BUDGET_THRESHOLDS = [1500, 5000, 15000];
const BUDGET_LABELS = ["0_15", "15_50", "50_150", "150_plus"];

function toBracket(valueCents, thresholds, labels) {
  if (valueCents == null || valueCents <= 0) return labels[0];
  for (let i = 0; i < thresholds.length; i++) {
    if (valueCents < thresholds[i]) return labels[i];
  }
  return labels[labels.length - 1];
}

export function toAovBracket(aovCents) {
  return toBracket(aovCents, AOV_THRESHOLDS, AOV_LABELS);
}

export function toBudgetBracket(dailyBudgetCents) {
  return toBracket(dailyBudgetCents, BUDGET_THRESHOLDS, BUDGET_LABELS);
}

// ── Geo region derivation ───────────────────────────────────────────────────

const STATE_TO_REGION = {
  // Northeast
  CT: "us_northeast", DE: "us_northeast", ME: "us_northeast", MD: "us_northeast",
  MA: "us_northeast", NH: "us_northeast", NJ: "us_northeast", NY: "us_northeast",
  PA: "us_northeast", RI: "us_northeast", VT: "us_northeast", DC: "us_northeast",
  // Southeast
  AL: "us_southeast", AR: "us_southeast", FL: "us_southeast", GA: "us_southeast",
  KY: "us_southeast", LA: "us_southeast", MS: "us_southeast", NC: "us_southeast",
  SC: "us_southeast", TN: "us_southeast", VA: "us_southeast", WV: "us_southeast",
  // Midwest
  IL: "us_midwest", IN: "us_midwest", IA: "us_midwest", KS: "us_midwest",
  MI: "us_midwest", MN: "us_midwest", MO: "us_midwest", NE: "us_midwest",
  ND: "us_midwest", OH: "us_midwest", SD: "us_midwest", WI: "us_midwest",
  // West
  AK: "us_west", AZ: "us_west", CA: "us_west", CO: "us_west", HI: "us_west",
  ID: "us_west", MT: "us_west", NV: "us_west", NM: "us_west", OR: "us_west",
  TX: "us_west", UT: "us_west", WA: "us_west", WY: "us_west",
};

/**
 * Derive a geo region from intake geo data.
 * If all selected states are in the same region, return that region.
 * If states span multiple regions or none selected, return "national".
 */
export function deriveGeoRegion(geo) {
  if (!geo?.states?.length) return "national";
  const regions = new Set(geo.states.map((s) => STATE_TO_REGION[s]).filter(Boolean));
  if (regions.size === 1) return [...regions][0];
  return "national";
}

// ── Product type derivation ─────────────────────────────────────────────────

const BUSINESS_MODEL_TO_PRODUCT_TYPE = {
  product: "physical_product",
  mixed: "physical_product",
  service: "service",
  saas: "digital_product",
  creator: "digital_product",
  nonprofit: "service",
};

/**
 * Derive product_type for benchmark keying from industry.
 * Maps industry → businessModel → product_type so the partition stays stable
 * when industry labels change.
 */
export function deriveProductType(industry) {
  if (!industry) return "physical_product";
  const model = inferBusinessModel({ industry });
  return BUSINESS_MODEL_TO_PRODUCT_TYPE[model] || "physical_product";
}

// ── Platform benchmark queries ──────────────────────────────────────────────

/**
 * Query platform_benchmarks for an exact dimension match.
 * Returns null if no match or insufficient data.
 */
// Source: master §7 platform_benchmarks v5 columns | confidence: HIGH
// margin_tier removed 2026-05-01 — buyer-behavior metrics don't depend on
// seller margin (see migration 20260501_v5_remove_margin_tier_dim.sql).
const PLATFORM_SELECT = "campaign_count, median_cpm_cents, p25_cpm_cents, p75_cpm_cents, median_ctr_pct, p25_ctr_pct, p75_ctr_pct, median_cvr_pct, p25_cvr_pct, p75_cvr_pct, median_cpa_cents, p25_cpa_cents, p75_cpa_cents, median_cpc_cents, median_cpl_cents, median_cpp_cents, median_roas, median_frequency, median_lpv_rate_pct, p25_lpv_rate_pct, p75_lpv_rate_pct, median_atc_per_lpv_pct, p25_atc_per_lpv_pct, p75_atc_per_lpv_pct, median_purchase_per_atc_pct, p25_purchase_per_atc_pct, p75_purchase_per_atc_pct, audience_role";

async function queryPlatformBenchmarks(supabase, dims) {
  // Required dimensions — always filter. Industry + product_type + objective
  // identify the population; ad_platform partitions Meta vs others.
  const query = supabase
    .from("platform_benchmarks")
    .select(PLATFORM_SELECT)
    .eq("ad_platform", dims.adPlatform)
    .eq("industry", dims.industry)
    .eq("product_type", dims.productType)
    .eq("objective", dims.objective)
    .order("computed_at", { ascending: false })
    .limit(1);

  // Optional dimensions — filter only when caller passed a value. Passing
  // null means "ignore this dimension" (the user hasn't stated it, so any
  // bucket is acceptable). Forcing the smallest-bracket default would bias
  // results toward small-budget / low-AOV campaigns.
  if (dims.aovBracket) query.eq("aov_bracket", dims.aovBracket);
  if (dims.budgetBracket) query.eq("daily_budget_bracket", dims.budgetBracket);
  if (dims.optimizationEvent) query.eq("optimization_event", dims.optimizationEvent);
  // "any" is the sentinel for "user hasn't picked geo yet — match across all
  // regions." Real user picks (including intentional national targeting via
  // deriveGeoRegion → "national") fall through and apply the filter.
  if (dims.geoRegion && dims.geoRegion !== "any") {
    query.eq("geo_region", dims.geoRegion);
  }
  if (dims.audienceRole) query.eq("audience_role", dims.audienceRole);

  const { data } = await query.maybeSingle();
  return data;
}

/**
 * Progressive relaxation: drop geo_region, then budget bracket, then AOV bracket.
 * Each step widens the match. Stop at the first match with enough campaigns.
 */
async function queryRelaxed(supabase, dims) {
  const relaxSteps = [
    // Step 1: drop geo_region (keep everything else)
    { ...dims, geoRegion: null },
    // Step 2: also drop budget bracket
    { ...dims, geoRegion: null, budgetBracket: null },
    // Step 3: also drop AOV bracket
    { ...dims, geoRegion: null, budgetBracket: null, aovBracket: null },
    // Step 4: also drop optimization_event
    { ...dims, geoRegion: null, budgetBracket: null, aovBracket: null, optimizationEvent: null },
  ];

  for (const relaxed of relaxSteps) {
    const query = supabase
      .from("platform_benchmarks")
      .select(PLATFORM_SELECT)
      .eq("ad_platform", relaxed.adPlatform)
      .eq("industry", relaxed.industry)
      .eq("product_type", relaxed.productType)
      .eq("objective", relaxed.objective)
      .order("computed_at", { ascending: false })
      .limit(1);

    if (relaxed.aovBracket) query.eq("aov_bracket", relaxed.aovBracket);
    if (relaxed.budgetBracket) query.eq("daily_budget_bracket", relaxed.budgetBracket);
    if (relaxed.optimizationEvent) query.eq("optimization_event", relaxed.optimizationEvent);
    if (relaxed.geoRegion && relaxed.geoRegion !== "any") {
      query.eq("geo_region", relaxed.geoRegion);
    }
    if (relaxed.audienceRole) query.eq("audience_role", relaxed.audienceRole);

    const { data } = await query.maybeSingle();
    if (data?.campaign_count >= 5) return data;
  }

  return null;
}

/**
 * Format a platform_benchmarks row into the standard metrics shape.
 */
function formatPlatformResult(row, source, confidence) {
  const layer = source === "blot_platform" ? "L3" : "L4";
  return {
    source,
    layer,
    layerName: source,
    confidence,
    cpmCents: row.median_cpm_cents,
    ctrPct: row.median_ctr_pct != null ? Number(row.median_ctr_pct) : null,
    cvrPct: row.median_cvr_pct != null ? Number(row.median_cvr_pct) : null,
    cpaCents: row.median_cpa_cents,
    cpcCents: row.median_cpc_cents ?? null,
    cplCents: row.median_cpl_cents ?? null,
    cppCents: row.median_cpp_cents ?? null,
    roas: row.median_roas != null ? Number(row.median_roas) : null,
    frequency: row.median_frequency != null ? Number(row.median_frequency) : null,
    campaignCount: row.campaign_count,
    // v5 funnel-stage rates (master §7) — null when row predates Phase E aggregator
    lpvRatePct: numOrNull(row.median_lpv_rate_pct),
    atcPerLpvPct: numOrNull(row.median_atc_per_lpv_pct),
    purchasePerAtcPct: numOrNull(row.median_purchase_per_atc_pct),
    perMetric: {
      cpm_cents:    { point: row.median_cpm_cents, p25: row.p25_cpm_cents, p75: row.p75_cpm_cents },
      ctr_pct:      { point: numOrNull(row.median_ctr_pct), p25: numOrNull(row.p25_ctr_pct), p75: numOrNull(row.p75_ctr_pct) },
      cvr_pct:      { point: numOrNull(row.median_cvr_pct), p25: numOrNull(row.p25_cvr_pct), p75: numOrNull(row.p75_cvr_pct) },
      cpa_cents:    { point: row.median_cpa_cents, p25: row.p25_cpa_cents, p75: row.p75_cpa_cents },
      lpv_rate_pct: { point: numOrNull(row.median_lpv_rate_pct), p25: numOrNull(row.p25_lpv_rate_pct), p75: numOrNull(row.p75_lpv_rate_pct) },
      atc_per_lpv_pct: { point: numOrNull(row.median_atc_per_lpv_pct), p25: numOrNull(row.p25_atc_per_lpv_pct), p75: numOrNull(row.p75_atc_per_lpv_pct) },
      purchase_per_atc_pct: { point: numOrNull(row.median_purchase_per_atc_pct), p25: numOrNull(row.p25_purchase_per_atc_pct), p75: numOrNull(row.p75_purchase_per_atc_pct) },
    },
    dataVolume: { campaigns: row.campaign_count, events: null },
    audienceRole: row.audience_role || "all",
    attributionText: source === "blot_platform"
      ? `Based on ${row.campaign_count} similar Blot campaigns`
      : `Based on ${row.campaign_count} similar Blot campaigns (relaxed match)`,
    evidenceLink: null,
  };
}

function numOrNull(v) { return v != null ? Number(v) : null; }

// ── External benchmark fallback ─────────────────────────────────────────────

/**
 * Extract metrics from curated industry benchmarks (existing playbook data).
 * Returns the same shape as platform benchmark results.
 */
function getExternalBenchmarks(industry, objective) {
  // L5: Industry × objective curated 2025/26 (master §6).
  // Prefer this over the L6 pooled-industry lookup whenever objective is known.
  if (objective) {
    const objBench = lookupBenchmark(industry, objective);
    if (objBench && (objBench.ctr_pct != null || objBench.cpa_cents != null || objBench.cpl_cents != null)) {
      return {
        source: "industry_objective",
        layer: "L5",
        layerName: "industry_objective_curated",
        confidence: "moderate",
        cpmCents: objBench.cpm_cents ?? null,
        ctrPct: objBench.ctr_pct ?? null,
        cvrPct: objBench.cvr_pct ?? null,
        cpaCents: objBench.cpa_cents ?? objBench.cpl_cents ?? null,
        cpcCents: objBench.cpc_cents ?? null,
        cplCents: objBench.cpl_cents ?? null,
        cppCents: objBench.cpa_cents ?? null,
        roas: objBench.roas ?? null,
        frequency: null,
        campaignCount: null,
        perMetric: pointsOnly({ cpm_cents: objBench.cpm_cents, ctr_pct: objBench.ctr_pct, cvr_pct: objBench.cvr_pct, cpa_cents: objBench.cpa_cents ?? objBench.cpl_cents }),
        dataVolume: { campaigns: null, events: null },
        attributionText: `Based on industry-objective data (${industry || "default"} · ${objective})`,
        evidenceLink: null,
      };
    }
  }

  // L6: pooled-industry lookup.
  const curated = lookupIndustryBenchmarks(industry);
  if (!curated) {
    // L7: Cross-industry fallback from benchmarks.js
    const cpmCents = Math.round((BENCHMARKS.CPM_LOW_CENTS + BENCHMARKS.CPM_HIGH_CENTS) / 2);
    const ctrPct = Math.round(((BENCHMARKS.CTR_LOW_PCT + BENCHMARKS.CTR_HIGH_PCT) / 2) * 100) / 100;
    return {
      source: "industry_cross_industry",
      layer: "L7",
      layerName: "cross_industry_medians",
      confidence: "low",
      cpmCents,
      ctrPct,
      cvrPct: null,
      cpaCents: BENCHMARKS.DEFAULT_PURCHASE_CPA_CENTS,
      cpcCents: null,
      cplCents: null,
      cppCents: null,
      roas: null,
      frequency: null,
      campaignCount: null,
      perMetric: pointsOnly({ cpm_cents: cpmCents, ctr_pct: ctrPct, cpa_cents: BENCHMARKS.DEFAULT_PURCHASE_CPA_CENTS }),
      dataVolume: { campaigns: null, events: null },
      attributionText: "Cross-industry baseline — limited confidence",
      evidenceLink: null,
    };
  }

  const cpmCents = curated.cpm_low_cents != null && curated.cpm_high_cents != null
    ? Math.round((curated.cpm_low_cents + curated.cpm_high_cents) / 2)
    : null;

  return {
    source: "industry_external",
    layer: "L6",
    layerName: "industry_pooled",
    confidence: "moderate",
    cpmCents,
    ctrPct: curated.ctr_pct ?? null,
    cvrPct: curated.conversion_rate_pct ?? null,
    cpaCents: curated.cpa_cents ?? null,
    cpcCents: null,
    cplCents: null,
    cppCents: curated.cpa_cents ?? null,
    roas: curated.avg_roas ?? null,
    frequency: null,
    campaignCount: null,
    perMetric: pointsOnly({ cpm_cents: cpmCents, ctr_pct: curated.ctr_pct, cvr_pct: curated.conversion_rate_pct, cpa_cents: curated.cpa_cents }),
    dataVolume: { campaigns: null, events: null },
    attributionText: `Based on ${industry || "industry"} pooled benchmarks`,
    evidenceLink: null,
  };
}

function pointsOnly(map) {
  const out = {};
  for (const [k, v] of Object.entries(map)) {
    out[k] = { point: v ?? null, p25: null, p75: null };
  }
  return out;
}

// ── Main resolution function ────────────────────────────────────────────────

/**
 * Resolve benchmarks via the 7-layer waterfall (master §6).
 *
 * @param {Object} args
 * @param {Object} args.supabase - Supabase client (service role for cross-user reads)
 * @param {string} [args.adPlatform="meta"]
 * @param {string} [args.userId] - For L1/L2 lookups (this product / this brand)
 * @param {string} [args.productId] - For L1 lookup (this product, this account)
 * @param {string} [args.industry]
 * @param {string} [args.productType]
 * @param {number} [args.aovCents]
 * @param {number} [args.dailyBudgetCents]
 * @param {string} [args.objective] - Blot-normalized objective (SALES, LEADS, etc.)
 * @param {string} [args.metaObjective] - Meta-keyed objective (OUTCOME_SALES, etc.) for L1/L2
 * @param {string} [args.optimizationEvent]
 * @param {string} [args.geoRegion]
 * @param {string} [args.audienceRole] - "prospecting" | "retention" | "all" (master §7)
 * @returns {Promise<{ source, layer, layerName, confidence, cpmCents, ctrPct, cvrPct, cpaCents, roas, campaignCount, perMetric, dataVolume, attributionText }>}
 */
export async function resolveBenchmarks({
  supabase,
  adPlatform = "meta",
  userId,
  productId,
  industry,
  productType,
  aovCents,
  dailyBudgetCents,
  objective,
  metaObjective,
  optimizationEvent,
  geoRegion,
  audienceRole,
}) {
  const resolvedProductType = productType || deriveProductType(industry);
  const l1l2Objective = metaObjective || (objective ? `OUTCOME_${objective}` : null);

  // L1/L2 only fire when this user has ANY product_learnings row — both layers
  // require ≥1 recent learnings row (L1: this product, L2: brand aggregate), so
  // with zero rows neither can fire. One cheap LIMIT-1 probe skips up to 3 empty
  // queries (L1 runs 2, L2 runs 1). Auto-activates once learnings accrue.
  if (supabase && userId && (await hasUserLearnings(supabase, userId))) {
    // L1: this product, this account
    if (productId) {
      try {
        const l1 = await resolveL1Benchmarks({ supabase, userId, productId, objective: l1l2Objective });
        if (l1) return l1;
      } catch (err) {
        console.warn("[resolveBenchmarks] L1 failed:", err.message);
      }
    }

    // L2: this brand, all products (brand-driven metrics only)
    try {
      const l2 = await resolveL2Benchmarks({ supabase, userId, objective: l1l2Objective });
      if (l2) return l2;
    } catch (err) {
      console.warn("[resolveBenchmarks] L2 failed:", err.message);
    }
  }

  // If missing required dimensions or no supabase, skip platform layer (L3/L4)
  if (!supabase || !industry || !objective) {
    console.warn("[resolveBenchmarks] skipping platform layer — missing:", { supabase: !!supabase, industry, objective });
    return getExternalBenchmarks(industry, objective);
  }

  // Bracket null/zero values to "unknown" so the platform query SKIPS the
  // dimension entirely (instead of silently bucketing everyone into the
  // smallest bracket). Forcing "0_15" when budget is unstated biases
  // projected CPA toward small-budget campaigns — which run hotter — and
  // that bias cascades into recommended_daily, kill rules, and verdicts.
  // Same rationale applies to AOV when not on file. resolveProductType ran
  // earlier so productType always has a default.
  const hasBudget = Number.isFinite(dailyBudgetCents) && dailyBudgetCents > 0;
  const hasAov = Number.isFinite(aovCents) && aovCents > 0;
  const dims = {
    adPlatform,
    industry,
    productType: resolvedProductType,
    aovBracket: hasAov ? toAovBracket(aovCents) : null,
    budgetBracket: hasBudget ? toBudgetBracket(dailyBudgetCents) : null,
    objective,
    optimizationEvent: optimizationEvent || null,
    // "any" sentinel = no geo filter (caller hasn't passed one). Distinct
    // from deriveGeoRegion("national") which means the user actively picked
    // national targeting and DOES want the filter applied.
    geoRegion: geoRegion || "any",
    audienceRole: audienceRole || null,
  };

  console.info("[resolveBenchmarks] dims:", JSON.stringify(dims));

  try {
    // L3/L4 only fire when platform_benchmarks has ANY row. One cheap LIMIT-1
    // probe skips up to 5 empty queries (L3 exact + L4's 4 relaxation steps).
    // Auto-activates once the cron aggregator populates the table.
    if (await hasPlatformBenchmarks(supabase)) {
      // L3: Platform exact match (10+ campaigns)
      const exact = await queryPlatformBenchmarks(supabase, dims);
      console.info("[resolveBenchmarks] exact match:", exact ? `${exact.campaign_count} campaigns` : "null");
      if (exact?.campaign_count >= 10) {
        return formatPlatformResult(exact, "blot_platform", "high");
      }

      // L4: Platform relaxed (drop geo, budget, AOV, optimization_event progressively; 5+ campaigns)
      const relaxed = await queryRelaxed(supabase, dims);
      if (relaxed) {
        return formatPlatformResult(relaxed, "blot_platform_relaxed", "moderate");
      }
    }
  } catch (err) {
    // Platform query failed — fall through to L5-L7 gracefully
    console.warn("[resolveBenchmarks] platform query failed:", err.message);
  }

  // L5/L6/L7: External industry benchmarks
  return getExternalBenchmarks(industry, objective);
}
