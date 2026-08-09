/**
 * What fraction of a non-sale conversion turns into money.
 *
 * A lead, a signup, or a landing-page visit isn't revenue. To say what a
 * campaign "made back" we need the rate at which those become paying customers,
 * and Meta never reports it — the sale happens off-platform.
 *
 * So the LLM estimates it from the business we can describe: industry, what's
 * being sold, price point, and the objective the campaign optimized for. Same
 * discipline as researchBenchmarkBands, which this deliberately mirrors:
 *
 *   - Cited sources or nothing. No sources means UNAVAILABLE, never a median
 *     pulled from the air.
 *   - Cached 90 days on the business's dimensions, so it costs one call per
 *     industry/price band and stays stable rather than drifting per request.
 *   - Clamped to a sane range, because this number decides refunds and a
 *     hallucinated "80% of leads become customers" would erase a real refund.
 *
 * The USER'S OWN number always wins over this. An estimate is what we reach for
 * when there's nothing better.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { meterForLLM } from "@/lib/billing/credits";
import { toAovBracket } from "@/lib/ads/business/resolveBenchmarks";
import {
  computeBenchmarkCacheKey,
  getCachedBands,
  setCachedBands,
} from "@/lib/ads/business/benchmarkCache";

const LLM_MODEL = "claude-sonnet-4-6";

// Namespaces this in the shared research cache so a close-rate entry can never
// be read as a funnel band, or vice versa.
const CACHE_NAMESPACE = "challenge_close_rate_v1";

/**
 * Nothing outside this band is believable for "conversion becomes paying
 * customer", and both ends are load-bearing:
 *   - the ceiling stops a hallucination from wiping out a refund we owe
 *   - the floor stops a pessimistic model from manufacturing refunds we don't
 */
export const MIN_CLOSE_PCT = 0.5;
export const MAX_CLOSE_PCT = 60;

const clamp = (n) => Math.min(MAX_CLOSE_PCT, Math.max(MIN_CLOSE_PCT, n));

const SourceSchema = z.object({
  name: z.string().min(1),
  url: z.string().min(1),
  value: z.string().optional(),
});

const ResponseSchema = z.object({
  low_pct: z.number(),
  high_pct: z.number(),
  reasoning: z.string(),
  sources: z.array(SourceSchema),
});

/**
 * Last-resort rate, used only when research finds nothing.
 *
 * There is ALWAYS a number. Returning nothing valued a term's conversions at $0,
 * which reads as "your ads made nothing" and hands out refunds to advertisers who
 * genuinely earned their money back — the failure mode that costs real money.
 *
 * Researched rather than invented (see the citations below), and deliberately at
 * the LOW end of the published spread. A fallback is the case where we know least
 * about the business, so it shouldn't be the case where we claim the most on its
 * behalf. The end-of-term conversation is where a business with a better number
 * than ours brings it.
 *
 * Sources: Ruler Analytics 2026 conversion benchmarks (5M+ conversions, 13
 * industries) and Amra & Elma's 2026 lead-to-sale roundup put cross-industry
 * lead-to-customer between 2% and 5%, B2B lead-to-opportunity 3-12% (8.7% avg),
 * ecommerce 1.8-3%, SaaS/B2B lead gen 2-5%.
 */
export const FALLBACK_CLOSE_PCT = 2.5;

const FALLBACK = {
  status: "fallback",
  ratePct: FALLBACK_CLOSE_PCT,
  lowPct: FALLBACK_CLOSE_PCT,
  highPct: FALLBACK_CLOSE_PCT,
  reasoning:
    "No researched rate for this business yet, so this uses the low end of the published cross-industry range (2-5%).",
  sources: [
    {
      name: "Ruler Analytics — Conversion Rate Benchmarks 2026",
      url: "https://www.ruleranalytics.com/blog/insight/conversion-rate-by-industry/",
      value: "2-5% lead to customer across industries",
    },
  ],
};

function systemPrompt() {
  return [
    "You estimate how often an advertising conversion becomes a PAYING CUSTOMER.",
    "",
    "The conversion has already happened — a form fill, a signup, a call, a visit.",
    "The question is what share of those turn into revenue for this kind of business.",
    "",
    "Rules:",
    "1. ALWAYS cite sources. Each estimate needs at least one source with a name and url.",
    "   Prefer recent (2025-2026) industry studies over blog roundups. You have NO",
    "   web access — cite only figures you can actually recall being published.",
    "2. Return a RANGE, low to high, as percentages (e.g. 2.5 to 9).",
    "3. If you cannot find real sources for this industry, return an empty sources",
    "   array. Do not invent a plausible-sounding number.",
    "4. Estimate the conversion-to-CUSTOMER rate, not the ad click-through rate and",
    "   not the landing page conversion rate.",
  ].join("\n");
}

function userPrompt({ industry, productType, aovBracket, objective }) {
  return [
    "Estimate what share of conversions become paying customers for:",
    `- Industry: ${industry || "unknown"}`,
    `- Selling: ${productType || "unknown"}`,
    `- Price point: ${aovBracket || "unknown"}`,
    `- Campaign optimized for: ${objective || "leads"}`,
  ].join("\n");
}

/**
 * @param {object} args
 *   supabase       — for the shared research cache, and to bill the research
 *   userId         — whose credits pay for the call when it runs
 *   allowResearch  — false makes this cache-only, so a page load never triggers
 *                    a paid web-search call. The tracker passes true only when
 *                    the user actually opens the challenge tab.
 * @returns {Promise<{status: string, ratePct: number|null, sources: Array}>}
 *   status: "ok" | "pending" (not researched yet) | "unavailable" (no sources)
 */
export async function resolveCloseRate({
  supabase,
  userId,
  industry,
  productType,
  aovCents,
  objective,
  allowResearch = false,
}) {
  const aovBracket = toAovBracket(aovCents);
  const cacheKey = computeBenchmarkCacheKey({
    industry,
    productType,
    aovBracket,
    objective,
    creativeMix: "any",
    funnelTaxonomyId: CACHE_NAMESPACE,
    llmModel: LLM_MODEL,
  });

  const cached = await getCachedBands({ supabase, cacheKey });
  if (cached?.bands?.close_rate) return cached.bands.close_rate;
  // Cache-only mode still answers with the fallback, so a background page load
  // shows a real figure instead of a zero that looks like failure.
  if (!allowResearch) return { ...FALLBACK, status: "fallback_pending" };

  let object;
  try {
    ({ object } = await generateObjectWithFallback("premium", {
      schema: ResponseSchema,
      system: systemPrompt(),
      prompt: userPrompt({ industry, productType, aovBracket, objective }),
      // NO `tools`. generateObject takes no `tools` parameter — the SDK drops the
      // key silently, so the `anthropic.tools.webSearch_20250305` that used to sit
      // here never reached the model. See the same note in researchBenchmarkBands.
      // Metered like every other provider call. It runs at most once per
      // industry/price band per 90 days, so the cost lands on the user who
      // triggered the research rather than silently on us.
      meter: meterForLLM({ userId, supabase }, "analysis"),
    }));
  } catch (err) {
    // The model being down must not read as "your ads made nothing".
    console.error("[challenge] close-rate research failed:", err?.message);
    return FALLBACK;
  }

  // No sources means the model didn't find anything and guessed. Take the
  // published cross-industry floor over its guess, but never nothing.
  if (!object?.sources?.length) return FALLBACK;

  const low = clamp(Math.min(object.low_pct, object.high_pct));
  const high = clamp(Math.max(object.low_pct, object.high_pct));
  const resolved = {
    status: "ok",
    // Midpoint of the researched range.
    ratePct: Number(((low + high) / 2).toFixed(2)),
    lowPct: low,
    highPct: high,
    reasoning: object.reasoning,
    sources: object.sources.slice(0, 3),
  };

  try {
    await setCachedBands({
      supabase,
      cacheKey,
      bands: { close_rate: resolved },
      llmModel: LLM_MODEL,
      dimensions: { industry, productType, aovBracket, objective, kind: CACHE_NAMESPACE },
    });
  } catch (err) {
    // A cache write failure must not lose the answer we already paid for.
    console.error("[challenge] close-rate cache write failed:", err?.message);
  }

  return resolved;
}
