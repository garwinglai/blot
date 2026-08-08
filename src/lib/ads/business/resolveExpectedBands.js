/**
 * resolveExpectedBands — entry point for the 3-tier band cascade.
 *
 * Walks the cascade for each metric in the plan's funnel catalog
 * (`dimensions.funnelTaxonomyId` — ecom_dtc_v1 by default, saas_signup_v1 for
 * signup-led businesses):
 *
 *   Tier 1a  resolveProductLearningsBands (per-campaign grain, this product)
 *   Tier 1b  resolveProductLearningsBands (per-campaign grain, brand-wide fallback)
 *   Tier 2   researchBenchmarkBands       (LLM + web search, cached 90d)
 *   Tier 3   tier3_unavailable sentinel   (band with null low/high)
 *
 * Architecture (Path C):
 *   This function resolves BASE bands (13 metrics) at the (product × context)
 *   grain. The result is cached on `products.expected_bands` by the refresh
 *   service. Per-plan synthetic bands (impression count, margin_adjusted_roas)
 *   are computed at plan-composition time via `addSyntheticPlanLevelBands` —
 *   they depend on per-plan inputs (budget, duration, margin) and can't be
 *   cached at the product level.
 *
 * Special-case at this layer:
 *   - `aov` uses product price + cohort variance when cohort data is
 *     available; falls back to product price ± 15% default variance.
 *
 * Returns: ordered array of base ExpectedBand entries (13 for mixed/video,
 * 12 for static_only — hook + hold_rate excluded).
 */

import {
  bandMetricSchema,
  bandMetricsForCreativeMix,
  FUNNEL_TAXONOMY_ID,
  SAAS_FUNNEL_TAXONOMY_ID,
} from "@/lib/ads/plan/v5/funnelTaxonomy.constants";
import { resolveProductLearningsBands } from "./resolveProductLearningsBands";
import { researchBenchmarkBands } from "./researchBenchmarkBands";

// Source: practitioner default for AOV variance when no cohort data | confidence: MODERATE
const DEFAULT_AOV_SPREAD_PCT = 0.15;
// Source: minimum cohort sample for AOV variance estimation | confidence: MODERATE
const AOV_COHORT_MIN = 30;

/**
 * Synthetic metric keys — computed at plan-composition time, NOT cached
 * at the product level. See `addSyntheticPlanLevelBands` below.
 */
export const SYNTHETIC_PLAN_LEVEL_METRICS = Object.freeze(["impression", "margin_adjusted_roas"]);

/**
 * @param {Object} args
 * @param {Object} args.supabase — service-role client
 * @param {string} args.userId
 * @param {string} [args.productId]
 * @param {Object} args.dimensions — { industry, productType, aovBracket, objective, creativeMix }
 * @param {Object} [args.economics] — { aovCents, marginPercent } — only aovCents is used at base resolution time
 * @param {Object} [args.cohort] — { size, productAovCents, purchaseCount } for AOV variance
 * @returns {Promise<Array<Object>>} base expected_bands array (synthetic metrics excluded)
 */
export async function resolveExpectedBands({
  supabase, userId, productId, dimensions,
  economics = {}, cohort = null,
} = {}) {
  // Which funnel's catalog we resolve is the whole ballgame: this loop asks
  // Tier 2 to research every metric it's handed, so the ecom catalog on a
  // signup-led business produces a confident, cited add-to-cart rate for a
  // product that has no cart.
  const taxonomyId = dimensions?.funnelTaxonomyId || FUNNEL_TAXONOMY_ID;
  const allTargetMetrics = bandMetricsForCreativeMix(dimensions?.creativeMix || "mixed", taxonomyId);
  // Exclude per-plan synthetics — they get added at plan composition time.
  const targetMetrics = allTargetMetrics.filter((m) => !SYNTHETIC_PLAN_LEVEL_METRICS.includes(m.metric));
  const targetKeys = targetMetrics.map((m) => m.metric);

  // Tier 1 pass — product-scoped past-campaign learnings.
  const tier1ProductLearnings = await resolveProductLearningsBands({
    supabase, userId, productId, objective: dimensions?.objective,
  });
  const resolved = new Map();
  mergeBands(resolved, tier1ProductLearnings);
  console.info(`[Path C] resolveExpectedBands Tier1-product: product_learnings=${tier1ProductLearnings.size} totalResolved=${resolved.size}/${targetKeys.length}`);

  // Brand-wide fallback for metrics still unresolved.
  const stillMissing = (filter) => targetKeys.filter((k) => filter(k));
  const needsBrandFallback = stillMissing((k) => !resolved.has(k));
  if (needsBrandFallback.length > 0) {
    const tier1BrandLearnings = await resolveProductLearningsBands({
      supabase, userId, objective: dimensions?.objective,
    });
    mergeBands(resolved, tier1BrandLearnings, needsBrandFallback);
    console.info(`[Path C] resolveExpectedBands Tier1-brand: product_learnings=${tier1BrandLearnings.size} totalResolved=${resolved.size}/${targetKeys.length}`);
  }

  // Special-case the per-customer value metric before deciding the Tier 2
  // missing list. Ecom calls it `aov` and derives it from product price +
  // cohort variance; the signup funnel calls it `ltv` and takes it from
  // owner-stated economics, because no pixel can measure lifetime value
  // inside an attribution window.
  const valueMetric = taxonomyId === SAAS_FUNNEL_TAXONOMY_ID ? "ltv" : "aov";
  if (!resolved.has(valueMetric)) {
    const valueBand = computeValueBand({ metricKey: valueMetric, economics, cohort, taxonomyId });
    if (valueBand) resolved.set(valueMetric, valueBand);
  }

  // Tier 2 — LLM research for everything still missing.
  const tier2Missing = targetKeys.filter((k) => !resolved.has(k));
  if (tier2Missing.length > 0) {
    console.info(`[Path C] resolveExpectedBands Tier2: calling LLM for ${tier2Missing.length} metrics: ${tier2Missing.join(",")}`);
    const tier2Start = Date.now();
    const tier2 = await researchBenchmarkBands({
      supabase, dimensions, missingMetrics: tier2Missing,
    });
    mergeBands(resolved, tier2, tier2Missing);
    console.info(`[Path C] resolveExpectedBands Tier2 complete: resolved=${tier2.size}/${tier2Missing.length} elapsedMs=${Date.now() - tier2Start}`);
  }

  // Final pass — fill tier3_unavailable for any target metric without a band.
  let tier3FilledCount = 0;
  for (const key of targetKeys) {
    if (!resolved.has(key)) {
      resolved.set(key, tier3UnavailableBand(key));
      tier3FilledCount += 1;
    }
  }
  if (tier3FilledCount > 0) {
    console.info(`[Path C] resolveExpectedBands Tier3-fallback: ${tier3FilledCount} metrics unavailable`);
  }

  // Return in catalog order (predictable for downstream consumers + UI).
  return targetMetrics.map((m) => resolved.get(m.metric)).filter(Boolean);
}

/**
 * Add per-plan synthetic bands to a base bands array. Pure sync.
 *
 * Called by plan composition (buildHypothesis) after reading the cached
 * base bands from products.expected_bands. Synthesizes the two metrics
 * that depend on per-plan inputs (budget, duration, margin) and can't
 * be cached at the product level:
 *   - `impression` = (daily_budget × duration) ÷ CPM band
 *   - `margin_adjusted_roas` = ROAS band × margin%
 *
 * @param {Array<Object>} baseBands — base bands from products.expected_bands (or fresh resolve)
 * @param {Object} planInputs
 * @param {number} [planInputs.dailyBudgetCents]
 * @param {number} [planInputs.durationDays]
 * @param {number} [planInputs.marginPercent]
 * @param {"video"|"static_only"|"mixed"} [planInputs.creativeMix="mixed"]
 * @param {string} [planInputs.funnelTaxonomyId] - must match the taxonomy the base bands were resolved under
 * @returns {Array<Object>} bands with synthetic entries appended
 */
export function addSyntheticPlanLevelBands(baseBands, {
  dailyBudgetCents = null, durationDays = null, marginPercent = null,
  creativeMix = "mixed", funnelTaxonomyId = FUNNEL_TAXONOMY_ID,
} = {}) {
  // Must be the same catalog the base bands came from — this function emits in
  // catalog order and drops anything not in it, so an ecom catalog here would
  // silently discard every saas-only band the resolver just produced.
  const targetMetrics = bandMetricsForCreativeMix(creativeMix, funnelTaxonomyId);
  const baseByMetric = new Map(baseBands.map((b) => [b.metric, b]));
  const result = new Map(baseBands.map((b) => [b.metric, b]));

  for (const syntheticKey of SYNTHETIC_PLAN_LEVEL_METRICS) {
    if (!targetMetrics.some((m) => m.metric === syntheticKey)) continue;

    let band = null;
    if (syntheticKey === "impression") {
      band = computeImpressionBand({
        cpmBand: baseByMetric.get("cpm"),
        dailyBudgetCents, durationDays,
      });
    } else if (syntheticKey === "margin_adjusted_roas") {
      band = computeMarginAdjustedRoasBand({
        roasBand: baseByMetric.get("roas"),
        marginPercent,
      });
    }
    result.set(syntheticKey, band || tier3UnavailableBand(syntheticKey));
  }

  // Emit in catalog order.
  return targetMetrics.map((m) => result.get(m.metric)).filter(Boolean);
}

function mergeBands(target, sourceMap, restrictTo = null) {
  if (!sourceMap || sourceMap.size === 0) return;
  for (const [metric, band] of sourceMap.entries()) {
    if (restrictTo && !restrictTo.includes(metric)) continue;
    if (!target.has(metric)) target.set(metric, band);
  }
}

/**
 * Build the per-customer value band — `aov` for ecom, `ltv` for signup funnels.
 *
 * The signup funnel prefers an explicitly stated lifetime value and only falls
 * back to single-period revenue when the owner hasn't given one. That fallback
 * is deliberately conservative rather than clever: guessing a retention curve
 * to inflate one month into an LTV would fabricate the single number the whole
 * break-even rests on.
 */
function computeValueBand({ metricKey = "aov", economics, cohort, taxonomyId }) {
  const point = metricKey === "ltv"
    ? (economics?.ltvCents ?? economics?.aovCents)
    : economics?.aovCents;
  if (!Number.isFinite(point) || point <= 0) return null;

  const schema = bandMetricSchema(metricKey, taxonomyId);
  // Cohort purchase variance is an ecommerce signal. An LTV stated by the
  // owner carries no cohort spread, so it takes the default band.
  const hasCohort = metricKey === "aov"
                    && cohort && Number.isFinite(cohort.purchaseCount) && cohort.purchaseCount >= AOV_COHORT_MIN
                    && Number.isFinite(cohort.productAovCents);
  // When cohort data is thin, fall back to ±15% spread around the product price.
  const spreadPct = hasCohort ? cohortAovSpreadPct(cohort) : DEFAULT_AOV_SPREAD_PCT;
  const low = Math.round(point * (1 - spreadPct));
  const high = Math.round(point * (1 + spreadPct));

  return {
    kind: schema.kind,
    metric: schema.metric,
    display_name: schema.display_name,
    unit: schema.unit,
    low, high, point,
    source: hasCohort
      ? {
          tier: "tier1_product_learnings",
          tier_label: "Your cohort purchase variance",
          attribution_text: `Based on ${cohort.purchaseCount} past purchases of this product`,
          evidence_link: "/home?panel=campaigns",
        }
      : metricKey === "ltv"
        ? {
            tier: "tier1_product_learnings",
            tier_label: economics?.ltvCents != null
              ? "Your stated lifetime value"
              : "Single-period revenue (no lifetime value set)",
            // Naming the fallback matters. Break-even keys off this number, and
            // one billing period understates what a subscriber is worth — the
            // owner should see that it's a floor, not an estimate.
            attribution_text: economics?.ltvCents != null
              ? "Lifetime value you set, ±15% spread"
              : "No lifetime value set, so this uses one billing period. Real break-even is higher.",
            evidence_link: null,
          }
        : {
          tier: "tier1_product_learnings",
          tier_label: "Product price ± default variance",
          attribution_text: "Default ±15% spread around product price (insufficient cohort data for variance estimate)",
          evidence_link: null,
        },
    // An LTV we had to substitute single-period revenue for is a floor we
    // inferred, not a number anyone gave us. Don't dress it up as moderate.
    confidence: hasCohort
      ? "high"
      : (metricKey === "ltv" && economics?.ltvCents == null ? "low" : "moderate"),
    data_volume: hasCohort ? { events: cohort.purchaseCount } : {},
    requires: schema.requires || [],
  };
}

function cohortAovSpreadPct(cohort) {
  // Conservative: scale spread by cohort size — more purchases = tighter band.
  // 30 purchases → 20% spread; 100+ purchases → 10% spread.
  if (cohort.purchaseCount >= 100) return 0.10;
  if (cohort.purchaseCount >= 60) return 0.15;
  return 0.20;
}

function computeImpressionBand({ cpmBand, dailyBudgetCents, durationDays }) {
  const schema = bandMetricSchema("impression");
  if (!schema) return null;
  if (!cpmBand || cpmBand.low == null || cpmBand.high == null) return null;
  if (!Number.isFinite(dailyBudgetCents) || !Number.isFinite(durationDays)) return null;

  const totalSpendUsd = (dailyBudgetCents / 100) * durationDays;
  // High CPM → low impression count, and vice versa.
  const low = Math.round((totalSpendUsd / cpmBand.high) * 1000);
  const high = Math.round((totalSpendUsd / cpmBand.low) * 1000);
  const point = cpmBand.point ? Math.round((totalSpendUsd / cpmBand.point) * 1000) : null;

  return {
    kind: schema.kind,
    metric: schema.metric,
    display_name: schema.display_name,
    unit: schema.unit,
    low, high, point,
    source: {
      tier: cpmBand.source.tier,
      tier_label: "Projected from budget + CPM band",
      attribution_text: `Computed from $${(totalSpendUsd).toFixed(0)} spend ÷ CPM band (${cpmBand.source.attribution_text})`,
      evidence_link: cpmBand.source.evidence_link,
    },
    confidence: cpmBand.confidence,
    data_volume: cpmBand.data_volume || {},
    requires: schema.requires || [],
  };
}

function computeMarginAdjustedRoasBand({ roasBand, marginPercent }) {
  const schema = bandMetricSchema("margin_adjusted_roas");
  if (!schema) return null;
  if (!roasBand || roasBand.low == null || roasBand.high == null) return null;
  if (!Number.isFinite(marginPercent) || marginPercent <= 0) return null;

  const m = marginPercent / 100;
  return {
    kind: schema.kind,
    metric: schema.metric,
    display_name: schema.display_name,
    unit: schema.unit,
    low: round2(roasBand.low * m),
    high: round2(roasBand.high * m),
    point: roasBand.point != null ? round2(roasBand.point * m) : null,
    source: {
      tier: roasBand.source.tier,
      tier_label: "Computed from ROAS × margin",
      attribution_text: `${roasBand.source.attribution_text} × ${marginPercent}% margin`,
      evidence_link: roasBand.source.evidence_link,
    },
    confidence: roasBand.confidence,
    data_volume: roasBand.data_volume || {},
    requires: schema.requires || [],
  };
}

function tier3UnavailableBand(metricKey) {
  const schema = bandMetricSchema(metricKey);
  if (!schema) return null;
  return {
    kind: schema.kind,
    metric: schema.metric,
    display_name: schema.display_name,
    unit: schema.unit,
    low: null, high: null, point: null,
    source: {
      tier: "tier3_unavailable",
      tier_label: "Benchmarks unavailable",
      attribution_text: "We couldn't find defensible benchmark sources for this metric. Proceed without comparison or retry plan generation.",
      evidence_link: null,
    },
    confidence: "low",
    data_volume: {},
    requires: schema.requires || [],
    ...(schema.applies_to ? { applies_to: schema.applies_to } : {}),
  };
}

function round2(v) {
  return Math.round(v * 100) / 100;
}
