/**
 * Three-layer benchmark resolution: user's own data > Blot platform > external industry.
 *
 * Layer 1: platform_benchmarks — aggregated from Blot users' actual campaign data,
 *   keyed by industry + business_type + product_type + AOV bracket + budget bracket
 *   + objective. Exact match first, then relax dimensions.
 *
 * Layer 2: External industry benchmarks — curated per-industry data from WordStream,
 *   Triple Whale, etc. (playbooks/industryBenchmarks.js).
 *
 * Layer 3: Cross-industry fallback — hardcoded medians from benchmarks.js.
 *
 * Returns { source, confidence, cpmCents, ctrPct, cvrPct, cpaCents, roas } —
 * a superset of what extractBenchmarkMetrics returns, so it's a drop-in replacement
 * for the industryMetrics parameter of resolveCalibratedMetrics.
 */

import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import { BENCHMARKS } from "@/playbooks/benchmarks";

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

const BUSINESS_TYPE_TO_PRODUCT_TYPE = {
  product: "physical_product",
  ecommerce: "physical_product",
  restaurant: "service",
  service: "service",
  saas: "digital_product",
  other: "physical_product",
};

/**
 * Derive product_type for benchmark keying from business_type.
 * business_type comes from business_profiles (set during brand kit import).
 */
export function deriveProductType(businessType) {
  if (!businessType) return "physical_product";
  return BUSINESS_TYPE_TO_PRODUCT_TYPE[businessType.toLowerCase()] || "physical_product";
}

// ── Platform benchmark queries ──────────────────────────────────────────────

/**
 * Query platform_benchmarks for an exact dimension match.
 * Returns null if no match or insufficient data.
 */
async function queryPlatformBenchmarks(supabase, dims) {
  const query = supabase
    .from("platform_benchmarks")
    .select("campaign_count, median_cpm_cents, median_ctr_pct, median_cvr_pct, median_cpa_cents, median_roas")
    .eq("ad_platform", dims.adPlatform)
    .eq("industry", dims.industry)
    .eq("business_type", dims.businessType)
    .eq("product_type", dims.productType)
    .eq("aov_bracket", dims.aovBracket)
    .eq("daily_budget_bracket", dims.budgetBracket)
    .eq("objective", dims.objective)
    .order("computed_at", { ascending: false })
    .limit(1);

  // Optional dimensions — only filter if provided
  if (dims.optimizationEvent) {
    query.eq("optimization_event", dims.optimizationEvent);
  }
  if (dims.geoRegion && dims.geoRegion !== "national") {
    query.eq("geo_region", dims.geoRegion);
  }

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
      .select("campaign_count, median_cpm_cents, median_ctr_pct, median_cvr_pct, median_cpa_cents, median_roas")
      .eq("ad_platform", relaxed.adPlatform)
      .eq("industry", relaxed.industry)
      .eq("business_type", relaxed.businessType)
      .eq("product_type", relaxed.productType)
      .eq("objective", relaxed.objective)
      .order("computed_at", { ascending: false })
      .limit(1);

    if (relaxed.aovBracket) query.eq("aov_bracket", relaxed.aovBracket);
    if (relaxed.budgetBracket) query.eq("daily_budget_bracket", relaxed.budgetBracket);
    if (relaxed.optimizationEvent) query.eq("optimization_event", relaxed.optimizationEvent);
    if (relaxed.geoRegion && relaxed.geoRegion !== "national") {
      query.eq("geo_region", relaxed.geoRegion);
    }

    const { data } = await query.maybeSingle();
    if (data?.campaign_count >= 5) return data;
  }

  return null;
}

/**
 * Format a platform_benchmarks row into the standard metrics shape.
 */
function formatPlatformResult(row, source, confidence) {
  return {
    source,
    confidence,
    cpmCents: row.median_cpm_cents,
    ctrPct: row.median_ctr_pct != null ? Number(row.median_ctr_pct) : null,
    cvrPct: row.median_cvr_pct != null ? Number(row.median_cvr_pct) : null,
    cpaCents: row.median_cpa_cents,
    roas: row.median_roas != null ? Number(row.median_roas) : null,
    campaignCount: row.campaign_count,
  };
}

// ── External benchmark fallback ─────────────────────────────────────────────

/**
 * Extract metrics from curated industry benchmarks (existing playbook data).
 * Returns the same shape as platform benchmark results.
 */
function getExternalBenchmarks(industry) {
  const curated = lookupIndustryBenchmarks(industry);
  if (!curated) {
    // Cross-industry fallback from benchmarks.js
    const cpmCents = Math.round((BENCHMARKS.CPM_LOW_CENTS + BENCHMARKS.CPM_HIGH_CENTS) / 2);
    const ctrPct = Math.round(((BENCHMARKS.CTR_LOW_PCT + BENCHMARKS.CTR_HIGH_PCT) / 2) * 100) / 100;
    return {
      source: "industry_cross_industry",
      confidence: "low",
      cpmCents,
      ctrPct,
      cvrPct: null,
      cpaCents: BENCHMARKS.DEFAULT_PURCHASE_CPA_CENTS,
      roas: null,
      campaignCount: null,
    };
  }

  // Curated per-industry data — midpoint CPM from low/high range
  const cpmCents = curated.cpm_low_cents != null && curated.cpm_high_cents != null
    ? Math.round((curated.cpm_low_cents + curated.cpm_high_cents) / 2)
    : null;

  return {
    source: "industry_external",
    confidence: "moderate",
    cpmCents,
    ctrPct: curated.ctr_pct ?? null,
    cvrPct: curated.conversion_rate_pct ?? null,
    cpaCents: curated.cpa_cents ?? null,
    roas: curated.avg_roas ?? null,
    campaignCount: null,
  };
}

// ── Main resolution function ────────────────────────────────────────────────

/**
 * Resolve benchmarks via the three-layer hierarchy.
 *
 * @param {Object} args
 * @param {Object} args.supabase - Supabase client (service role for cross-user reads)
 * @param {string} [args.adPlatform="meta"]
 * @param {string} [args.industry] - From brandKit.industry (21 categories)
 * @param {string} [args.businessType] - From business_profiles.business_type
 * @param {string} [args.productType] - Derived via deriveProductType() or explicit
 * @param {number} [args.aovCents] - Average order value in cents
 * @param {number} [args.dailyBudgetCents] - Daily budget in cents
 * @param {string} [args.objective] - Blot-normalized objective (SALES, LEADS, etc.)
 * @param {string} [args.optimizationEvent] - PURCHASE, ADD_TO_CART, etc.
 * @param {string} [args.geoRegion] - Derived via deriveGeoRegion() or explicit
 * @returns {Promise<{ source, confidence, cpmCents, ctrPct, cvrPct, cpaCents, roas, campaignCount }>}
 */
export async function resolveBenchmarks({
  supabase,
  adPlatform = "meta",
  industry,
  businessType,
  productType,
  aovCents,
  dailyBudgetCents,
  objective,
  optimizationEvent,
  geoRegion,
}) {
  // Derive product type if not explicitly provided
  const resolvedProductType = productType || deriveProductType(businessType);

  // If missing required dimensions or no supabase, skip platform layer
  if (!supabase || !industry || !businessType || !objective) {
    console.warn("[resolveBenchmarks] skipping platform layer — missing:", { supabase: !!supabase, industry, businessType, objective });
    return getExternalBenchmarks(industry);
  }

  const dims = {
    adPlatform,
    industry,
    businessType: businessType.toLowerCase(),
    productType: resolvedProductType,
    aovBracket: toAovBracket(aovCents),
    budgetBracket: toBudgetBracket(dailyBudgetCents),
    objective,
    optimizationEvent: optimizationEvent || null,
    geoRegion: geoRegion || "national",
  };

  console.info("[resolveBenchmarks] dims:", JSON.stringify(dims));

  try {
    // Layer 1: Exact match from platform benchmarks
    const exact = await queryPlatformBenchmarks(supabase, dims);
    console.info("[resolveBenchmarks] exact match:", exact ? `${exact.campaign_count} campaigns` : "null");
    if (exact?.campaign_count >= 10) {
      return formatPlatformResult(exact, "blot_platform", "high");
    }

    // Layer 1b: Relaxed match (drop geo, budget, AOV progressively)
    const relaxed = await queryRelaxed(supabase, dims);
    if (relaxed) {
      return formatPlatformResult(relaxed, "blot_platform_relaxed", "moderate");
    }
  } catch (err) {
    // Platform query failed — fall through to external benchmarks gracefully
    console.warn("[resolveBenchmarks] platform query failed:", err.message);
  }

  // Layer 2: External industry benchmarks
  return getExternalBenchmarks(industry);
}
