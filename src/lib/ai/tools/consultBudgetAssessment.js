/**
 * consult_budget_assessment — read-only tool for CONVERSE mode.
 *
 * Two layers of output:
 *
 *   1. funnelProjection (NEW, preferred) — calls the same funnelEstimator as
 *      the strategist's Path B Layer 3 cascade. Shares the global 7d cache
 *      (funnel_estimate_cache), so a budget question in chat and a campaign
 *      creation flow that hit the same canonical bucket return identical
 *      numbers, and the second call is a cache hit regardless of which
 *      surface fired first. Requires industry + product_type + (aov OR
 *      price). Defaults audience_role=cold, country=US — same defaults the
 *      strategist uses pre-intake.
 *
 *   2. industryBenchmarks + breakEvenROAS + viability (EXISTING) — kept for
 *      compatibility and as the fallback when the funnel inputs aren't
 *      available or the estimator declines. The LLM is instructed to prefer
 *      funnelProjection when present.
 *
 * Pure compute — no DB writes. funnelEstimator does its own cache reads/
 * writes against the funnel_estimate_cache table.
 */

import { tool } from "ai";
import { z } from "zod";
import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import { funnelEstimator } from "@/lib/ai/agents/strategist/funnelEstimator";
import { projectCpaRangeFromFunnel } from "@/lib/ads/business/mathHelpers";
import { normalizeProductType } from "@/constants/productTypes";

const OBJECTIVE_MAP = {
  SALES: "OUTCOME_SALES",
  LEADS: "OUTCOME_LEADS",
  TRAFFIC: "OUTCOME_TRAFFIC",
  AWARENESS: "OUTCOME_AWARENESS",
  ENGAGEMENT: "OUTCOME_ENGAGEMENT",
};

// Mirror strategist Path B (computeBudgetRecommendation): learning floor =
// projected_cpa × 50 events / 7 days. Keeping the constants here rather than
// importing from computeBudgetRecommendation.js because that file does heavy
// loader imports we don't need on the chat path.
const LEARNING_EVENTS = 50;
const LEARNING_DAYS = 7;

async function buildFunnelProjection({
  industry,
  productType,
  productName,
  priceCents,
  aovCents,
  marginPct,
  audienceRole,
  country,
  metaObjective,
  pixelEventCount,
  brandRecognition,
}) {
  if (!industry || !productType) return null;
  const normalizedType = normalizeProductType(productType);
  if (!normalizedType) return null;
  if (!priceCents && !aovCents) return null;

  const estimate = await funnelEstimator({
    product: {
      industry,
      type: normalizedType,
      name: productName || null,
      price_cents: priceCents ?? null,
      aov_cents: aovCents ?? priceCents ?? null,
      margin_pct: marginPct ?? null,
      landing_url: null,
    },
    intent: {
      planned_audience_role: audienceRole,
      planned_geo: { countries: [country], regions: [], radius_miles: null },
      planned_optimization_event: metaObjective === "OUTCOME_SALES" ? "PURCHASE" : null,
      current_iso_date: new Date().toISOString().slice(0, 10),
      planned_daily_budget_cents: null,
    },
    brand: {
      recognition_signal: brandRecognition,
      // Stub fields — same semantics as strategist's buildFunnelEstimatorContext.
      // Cache buckets "unknown" separately so chat-mode entries don't collide
      // with strategist-mode entries that have real signals.
      domain_age_days: "unknown",
      has_social_presence: "unknown",
    },
    customer: {},
    pixel: {
      event_count_lifetime: pixelEventCount ?? null,
      days_since_last_event: null,
    },
  });

  if (!estimate || estimate.declined) return null;
  if (!estimate.cpm_cents || !estimate.ctr_pct || !estimate.cvr_pct) return null;

  const range = projectCpaRangeFromFunnel({
    cpmLowCents: estimate.cpm_cents.low,
    cpmHighCents: estimate.cpm_cents.high,
    ctrPct: estimate.ctr_pct.mid,
    cvrPct: estimate.cvr_pct.mid,
  });
  if (!range) return null;

  // Conservative anchor: high end of CPA range (same convention as Path B
  // Layer 3 — sizes the budget to survive landing in the expensive auction).
  const projectedCpaCents = range.high;
  const recommendedDailyCents = Math.ceil((projectedCpaCents * LEARNING_EVENTS) / LEARNING_DAYS);

  // Confidence = lowest per-metric confidence (chain only as strong as weakest link).
  const order = { high: 3, moderate: 2, low: 1 };
  const confidences = [
    estimate.cpm_cents.confidence,
    estimate.ctr_pct.confidence,
    estimate.cvr_pct.confidence,
  ];
  const confidence = confidences.reduce(
    (acc, c) => ((order[c] || 0) < (order[acc] || 0) ? c : acc),
    "high",
  );

  return {
    projected_cpa_cents: projectedCpaCents,
    recommended_daily_cents: recommendedDailyCents,
    range,
    confidence,
    sources: {
      cpm: estimate.cpm_cents.sources,
      ctr: estimate.ctr_pct.sources,
      cvr: estimate.cvr_pct.sources,
    },
    reasoning: estimate.reasoning,
    caveats: estimate.caveats,
    cache_source: estimate.source, // "cache" | "ai"
    inputs_used: {
      industry, product_type: normalizedType, audience_role: audienceRole, country,
    },
  };
}

export function createConsultBudgetAssessmentTool(context) {
  const { brandKit } = context;

  return tool({
    description:
      "Compute a real CPA + daily-budget projection for the user's product (same engine the strategist uses when planning a campaign). " +
      "Also returns industry benchmarks, break-even metrics, and optional learning phase viability. " +
      "Call with no budget for benchmark-only questions ('what's a good ROAS?'). " +
      "Call with budget for adequacy questions ('is $1000/month enough?'). " +
      "For a personalized projection that matches campaign planning, chain consult_product_catalog first and pass product_type + aov_cents (or price_cents) + margin_percent.",
    inputSchema: z.object({
      daily_budget_cents: z.number().int().positive().optional()
        .describe("Daily budget in cents. Omit for benchmark-only questions. Provide for budget adequacy checks."),
      objective: z.enum(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"]).default("SALES")
        .describe("Campaign objective. Default SALES if user hasn't specified."),
      margin_percent: z.number().min(0).max(100).optional()
        .describe("Profit margin %. Get from consult_product_catalog if available."),
      aov_cents: z.number().int().positive().optional()
        .describe("Average order value in cents. Get from consult_product_catalog if available."),
      price_cents: z.number().int().positive().optional()
        .describe("Product price in cents. Used as AOV fallback for the funnel projection. Get from consult_product_catalog."),
      product_type: z.enum(["physical_product", "digital_product", "service", "subscription"]).optional()
        .describe("Product type enum. Pass from consult_product_catalog. Enables the funnel projection."),
      product_name: z.string().optional()
        .describe("Product name for context in the projection. Optional."),
      audience_role: z.enum(["cold", "retention", "lookalike"]).default("cold")
        .describe("Defaults to cold prospecting — matches the strategist's default for unqualified budget questions."),
      country: z.string().length(2).default("US")
        .describe("ISO-2 country code. Defaults to US."),
    }),
    execute: async ({
      daily_budget_cents,
      objective,
      margin_percent,
      aov_cents,
      price_cents,
      product_type,
      product_name,
      audience_role,
      country,
    }) => {
      try {
        const industryCategory = brandKit?.industry || null;
        const metaObjective = OBJECTIVE_MAP[objective] || "OUTCOME_SALES";

        // Compute break-even from margin if provided
        let breakEvenROAS = null;
        let breakEvenCPA = null;
        const effectiveAov = aov_cents ?? price_cents ?? null;
        if (margin_percent && margin_percent > 0) {
          breakEvenROAS = Math.round((1 / (margin_percent / 100)) * 100) / 100;
          if (effectiveAov) {
            breakEvenCPA = Math.round(effectiveAov * (margin_percent / 100));
          }
        }

        // Viability check only when budget is provided
        let viability = null;
        if (daily_budget_cents) {
          const result = learningPhaseViabilityCheck({
            dailyBudgetCents: daily_budget_cents,
            targetCpaCents: breakEvenCPA,
            adSetCount: 1,
            metaObjective,
            industryCategory,
            brandKit,
          });
          viability = {
            learningPhaseRisk: result.learningPhaseRisk,
            projectedWeeklyConversions: result.projectedWeeklyConversions,
            warning: result.warning,
            remedies: result.remedies,
            recommendedBudgetCents: result.recommendedBudgetCents,
            recommendedObjective: result.recommendedObjective,
          };
        }

        const benchmarks = lookupIndustryBenchmarks(industryCategory);

        // Funnel projection — same engine + cache as the strategist's Path B
        // Layer 3. Best-effort: returns null on missing inputs / decline, in
        // which case the LLM falls back to industryBenchmarks. Wrapped so a
        // thrown error never blocks the rest of the tool output.
        let funnelProjection = null;
        try {
          funnelProjection = await buildFunnelProjection({
            industry: industryCategory,
            productType: product_type,
            productName: product_name,
            priceCents: price_cents,
            aovCents: aov_cents,
            marginPct: margin_percent,
            audienceRole: audience_role,
            country,
            metaObjective,
            // Brand kit is the only signal we have on this surface — match
            // strategist's buildFunnelEstimatorContext mapping.
            brandRecognition: brandKit ? "established" : "new",
            pixelEventCount: null,
          });
        } catch (err) {
          console.warn("[consult_budget_assessment] funnelEstimator threw, falling back to industry benchmarks:", err.message);
        }

        return JSON.stringify({
          ...(funnelProjection && { funnelProjection }),
          ...(viability && { viability }),
          breakEvenROAS,
          breakEvenCPA,
          industryBenchmarks: benchmarks
            ? {
                cpc_cents: benchmarks.cpc_cents, cpm_low_cents: benchmarks.cpm_low_cents,
                cpm_high_cents: benchmarks.cpm_high_cents, cpa_cents: benchmarks.cpa_cents,
                cpl_cents: benchmarks.cpl_cents, ctr_pct: benchmarks.ctr_pct,
                conversion_rate_pct: benchmarks.conversion_rate_pct, avg_roas: benchmarks.avg_roas,
              }
            : null,
          industry: industryCategory || "unknown",
        });
      } catch (err) {
        return JSON.stringify({ error: err.message || "Budget assessment failed" });
      }
    },
  });
}
