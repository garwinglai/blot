/**
 * researchBenchmarkBands — Tier 2 of the 3-tier band cascade.
 *
 * Issues an LLM research call (Sonnet 4.6 with built-in web_search) that
 * fetches cited bands for the requested metrics. The LLM returns numeric
 * ranges + cited sources per metric; this module computes confidence
 * deterministically from those sources via computeBandConfidence.
 *
 * Cached by canonical input dimensions (90-day TTL). See benchmarkCache.js.
 *
 * AI-down handling: when the LLM call fails or returns 0 sources for a
 * metric, that metric gets a tier3_unavailable band with null low/high.
 * Resolver propagates this to the user (no silent fallback to generic
 * medians).
 *
 * Cost envelope per cache miss: ~$0.15-0.40 (8 web searches @ $0.01 each
 * + Sonnet 4.6 tokens). Cache hits are free + instant.
 */

import { z } from "zod";
import { anthropic } from "@ai-sdk/anthropic";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { ALL_BAND_METRICS, bandMetricSchema } from "@/lib/ads/plan/v5/funnelTaxonomy.constants";
import { computeBandConfidence } from "./computeBandConfidence";
import {
  computeBenchmarkCacheKey, getCachedBands, setCachedBands,
} from "./benchmarkCache";

const LLM_MODEL = "claude-sonnet-4-6";
const MAX_WEB_SEARCHES = 8;

// Source: master §16 — Zod-enforced LLM output schema | confidence: HIGH
const SourceSchema = z.object({
  name: z.string().min(1),
  url: z.string().min(1),
  date: z.string().optional(),  // ISO month e.g. "2026-03"
  value: z.string().optional(), // human verbatim e.g. "$14.20 median CPM"
});

const ALL_METRIC_KEYS = ALL_BAND_METRICS.map((m) => m.metric);

const LlmBandSchema = z.object({
  metric: z.enum(ALL_METRIC_KEYS),
  low: z.number().nullable(),
  high: z.number().nullable(),
  point: z.number().nullable(),
  sources: z.array(SourceSchema),
  rationale: z.string().optional(),
});

const LlmResponseSchema = z.object({
  bands: z.array(LlmBandSchema),
});

/**
 * Resolve Tier 2 bands for the requested metrics.
 *
 * @param {Object} args
 * @param {Object} args.supabase — service-role client for cache read/write
 * @param {Object} args.dimensions — canonical inputs
 * @param {string} args.dimensions.industry
 * @param {string} args.dimensions.productType
 * @param {"LOW"|"MID"|"HIGH"} args.dimensions.aovBracket
 * @param {string} args.dimensions.objective — e.g. "OUTCOME_SALES"
 * @param {"video"|"static_only"|"mixed"} args.dimensions.creativeMix
 * @param {string[]} args.missingMetrics — metric keys Tier 1 didn't resolve
 * @returns {Promise<Map<string, Object>>} Map of metric → ExpectedBand
 */
export async function researchBenchmarkBands({
  supabase, dimensions, missingMetrics = [],
} = {}) {
  if (!Array.isArray(missingMetrics) || missingMetrics.length === 0) {
    return new Map();
  }

  const cacheKey = computeBenchmarkCacheKey({ ...dimensions, llmModel: LLM_MODEL });
  const cached = await getCachedBands({ supabase, cacheKey });
  if (cached) {
    return mapBandsByMetric(cached.bands.filter((b) => missingMetrics.includes(b.metric)));
  }

  let llmResponse;
  try {
    llmResponse = await callLlmResearch({ dimensions, missingMetrics });
  } catch (err) {
    console.warn("[researchBenchmarkBands] LLM call failed:", err.message);
    return aiDownBands(missingMetrics);
  }

  const bands = llmResponse.bands.map((b) => buildBandFromLlm(b)).filter(Boolean);

  // Fill AI-down sentinels for any metric the LLM didn't return.
  const returnedKeys = new Set(bands.map((b) => b.metric));
  for (const metric of missingMetrics) {
    if (!returnedKeys.has(metric)) {
      const sentinel = aiDownBand(metric);
      if (sentinel) bands.push(sentinel);
    }
  }

  await setCachedBands({
    supabase, cacheKey, dimensions, bands, llmModel: LLM_MODEL,
  });

  return mapBandsByMetric(bands);
}

async function callLlmResearch({ dimensions, missingMetrics }) {
  const system = systemPrompt();
  const prompt = userPrompt({ dimensions, missingMetrics });

  const { object } = await generateObjectWithFallback("premium", {
    schema: LlmResponseSchema,
    system,
    prompt,
    tools: {
      web_search: anthropic.tools.webSearch_20250305({
        maxUses: MAX_WEB_SEARCHES,
      }),
    },
  });

  return object;
}

function systemPrompt() {
  return [
    "You are a paid-media benchmarking analyst for Meta (Facebook/Instagram) ads.",
    "Your job: find current (2025-2026) cited benchmark ranges for the requested metrics, for the specified industry + product + AOV bracket + objective.",
    "",
    "Rules:",
    "1. ALWAYS cite sources. Each band must include ≥1 source with name + url. Prefer 2+ sources per band.",
    "2. Use the web_search tool to find current benchmark publishers: Triple Whale, MHI Growth Engine, DTC Pages, Lebesgue, Klaviyo, Shopify, AdAmigo, Sovran, Vaizle, Billo, Northbeam, Foundry CRO.",
    "3. Return numeric ranges (P25-P75 where published; reasonable low/high estimate where only median is published).",
    "4. If you cannot find a defensible source for a metric, return that metric with sources=[] and null values. Do NOT fabricate.",
    "5. Express rates as percentages (e.g. 2.5 for 2.5%), not decimals (not 0.025).",
    "6. Costs in USD (e.g. 14.50 for $14.50 CPM).",
    "7. AOV in cents (e.g. 4500 for $45.00).",
    "8. Ratios (ROAS, frequency, margin_adjusted_roas) as decimals (e.g. 2.5 for 2.5×).",
    "9. Date format: ISO month (e.g. \"2026-03\") when known.",
  ].join("\n");
}

function userPrompt({ dimensions, missingMetrics }) {
  const metricLines = missingMetrics.map((key) => {
    const schema = bandMetricSchema(key);
    if (!schema) return null;
    return `- ${schema.metric} (${schema.display_name}, ${describeUnit(schema.unit)})`;
  }).filter(Boolean).join("\n");

  return [
    "Find Meta ads benchmark ranges for the following:",
    "",
    `Industry: ${dimensions.industry || "general DTC ecommerce"}`,
    `Product type: ${dimensions.productType || "physical good"}`,
    `AOV bracket: ${describeAovBracket(dimensions.aovBracket)}`,
    `Objective: ${dimensions.objective || "OUTCOME_SALES"}`,
    `Creative mix: ${dimensions.creativeMix || "mixed"}`,
    "",
    "Metrics needed:",
    metricLines,
    "",
    "Return a `bands` array, one entry per metric. Each band: { metric, low, high, point, sources[], rationale }.",
    "Use web_search to find current 2025-2026 published benchmarks. Cite every source.",
  ].join("\n");
}

function describeUnit(unit) {
  switch (unit) {
    case "rate_pct":       return "percentage";
    case "cost_usd":       return "USD";
    case "currency_cents": return "cents";
    case "ratio":          return "decimal ratio";
    case "count":          return "raw count";
    default:               return unit;
  }
}

function describeAovBracket(bracket) {
  switch (bracket) {
    case "LOW":  return "LOW (<$30 average order value)";
    case "MID":  return "MID ($30-$100 average order value)";
    case "HIGH": return "HIGH (>$100 average order value)";
    default:     return bracket || "unspecified";
  }
}

function buildBandFromLlm(llmBand) {
  const schema = bandMetricSchema(llmBand.metric);
  if (!schema) return null;

  const confidence = computeBandConfidence({
    sources: llmBand.sources,
    low: llmBand.low,
    high: llmBand.high,
    point: llmBand.point,
  });

  if (confidence === "none") {
    return aiDownBand(llmBand.metric);
  }

  return {
    kind: schema.kind,
    metric: schema.metric,
    display_name: schema.display_name,
    unit: schema.unit,
    low: llmBand.low,
    high: llmBand.high,
    point: llmBand.point,
    source: {
      tier: "tier2_llm_research",
      tier_label: "AI research with cited sources",
      attribution_text: llmBand.sources.length === 1
        ? `${llmBand.sources[0].name}${llmBand.sources[0].date ? ` (${llmBand.sources[0].date})` : ""}`
        : `${llmBand.sources.length} cited sources (${llmBand.sources.slice(0, 2).map((s) => s.name).join(", ")}…)`,
      evidence_link: llmBand.sources[0]?.url || null,
      cited_sources: llmBand.sources,
    },
    confidence,
    data_volume: { sources: llmBand.sources.length },
    requires: schema.requires || [],
    ...(schema.applies_to ? { applies_to: schema.applies_to } : {}),
  };
}

function aiDownBand(metricKey) {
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

function aiDownBands(missingMetrics) {
  const map = new Map();
  for (const key of missingMetrics) {
    const band = aiDownBand(key);
    if (band) map.set(key, band);
  }
  return map;
}

function mapBandsByMetric(bands) {
  const map = new Map();
  for (const b of bands) map.set(b.metric, b);
  return map;
}
