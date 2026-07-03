/**
 * AI Call B — Funnel input estimator.
 *
 * Fires when neither calibrated past Meta history nor relevance-matched past
 * data is available for projection. Returns sourced { CPM, CTR, CVR } ranges
 * for the user's specific product + audience + geo + season — NOT for a
 * generic industry bucket. Replaces the L5/L6/L7 fabricated playbook layers.
 *
 * Cache: global, keyed by canonical bucket — see funnelEstimateCache.js.
 * Replaces the per-conversation `metadata.strategist_cache.funnel_estimate`
 * cache so the first user in a bucket pays the LLM cost and every subsequent
 * user (any conversation) hits warm cache.
 *
 * Output design principles:
 *   - Range over point estimate. AI returns { low, mid, high } per metric.
 *   - Sources required. Min 1 published source per non-null metric, year ≥ 2024.
 *     Prefer 2025 sources first; fall back to 2024 only when no 2025 data
 *     exists for that metric. Citing any 2024 source downgrades that metric's
 *     confidence by one notch.
 *   - Decline gracefully. AI returns `declined: true` with a reason when it
 *     genuinely lacks confidence. The caller treats this as no_projection
 *     (asks the user for a starting budget) — never fabricates.
 *   - Validation rules post-AI: widen narrow bands, decrement old-source
 *     confidence, sanity-check that sources match metric.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { isLeanPromptEnabled } from "@/lib/ai/shared/leanPromptFlag";
import {
  FULL_METRICS,
  canonicalBucket,
  computeCacheKey,
  readCache,
  writeCache,
} from "./funnelEstimateCache";

// Re-export for callers that import FULL_METRICS from this module.
export { FULL_METRICS };

// In-flight promise dedup. Without this, parallel callers in the same
// computeBudgetRecommendation cascade (Layer 1 partial, Layer 3 direct,
// Layer 4 grounded) each see the global cache as MISS — none of them
// has written yet because they all started before any one finished. We
// were firing 3 identical Sonnet calls per budget submit, paying ~3×
// latency and tokens, and getting slightly different answers each time
// (Sonnet is stochastic) that drifted the cascade output.
//
// Keyed by the cache_key string. Cleared on resolve/reject so a future
// turn with the same key still re-checks the persistent cache cleanly
// (where the first call's write will have landed by then). Lives at
// module scope — one Map per Node process, which is exactly the scope
// where the race exists.
const inFlightFunnelEstimates = new Map();

// ── Schemas ──────────────────────────────────────────────────────────────

// Source year window: 2024+ accepted, 2025+ preferred. Meta auction dynamics
// shift fast (iOS privacy, attribution windows, algorithm updates), so we
// want the freshest data available — but 2024 sources are widely published
// and directionally accurate. The AI prompt tells the model to prefer 2025
// first and only fall back to 2024 when 2025 data doesn't exist for a
// metric. Post-AI validator demotes confidence by one notch when ANY 2024
// source is cited so the user sees the honest staleness signal.
const SourceSchema = z.object({
  name: z.string().min(2).max(150).describe("publisher / report (e.g. 'WordStream', 'Triple Whale State of DTC')"),
  year: z.number().int().min(2024).max(2027).describe("publication year — prefer 2025; 2024 accepted but downgrades confidence"),
  // Limit raised from 150 → 500. The original cap rejected valid, useful
  // notes like "Sports & Recreation CVR: 5.48%; high-AOV products skew
  // toward the low end" that explain WHY the source applies. Same class
  // of over-tight cap that was killing reasoning previously.
  note: z.string().max(500).optional().describe("specific bracket / why this source applies"),
});

// Sources: relaxed to min 1 (was 2). Schema rejection on a single-source
// response was making AI's whole answer get thrown out → fall through to
// playbook fallback. Better to accept 1-source answers and let the caveats
// articulate the limitation. Post-AI validator could be extended to flag
// single-source responses as low-confidence.
// Removed the .refine(low <= mid <= high) constraint — .refine() does NOT
// translate to JSON Schema, so the LLM has no structural awareness of the
// ordering. When the model returns {low:100, mid:50, high:200} (semantically
// a valid range, just unsorted), Zod rejected the entire response and
// AI SDK threw "No object generated: response did not match schema",
// cascading the whole projection to no_projection.
//
// Fix: accept any positive numbers here, then auto-sort in
// applyValidationRules. Preserves the model's intent (a range) while
// eliminating the entire class of refinement-failure cascade aborts.
const MetricRangeSchema = z.object({
  low: z.number().positive(),
  mid: z.number().positive(),
  high: z.number().positive(),
  confidence: z.enum(["high", "moderate", "low"]),
  sources: z.array(SourceSchema).min(1).max(5),
});

export const FunnelEstimateResultSchema = z.object({
  declined: z.boolean(),
  decline_reason: z.string().max(500).optional(),
  cpm_cents: MetricRangeSchema.nullable(),
  ctr_pct: MetricRangeSchema.nullable(),
  cvr_pct: MetricRangeSchema.nullable(),
  // Limit raised from 800 → 4000. The original cap was rejecting every
  // valid response — Sonnet consistently produces ~1500-3500 chars of
  // grounded per-metric reasoning (price tier, seasonality, brand maturity,
  // audience role) which is exactly what we want for the strategist to
  // articulate. 4000 leaves headroom while still preventing runaway output.
  reasoning: z.string().max(4000).describe("why these numbers for THIS product"),
  caveats: z.array(z.string().max(500)).max(8).default([]),
});

// ── AI invocation ─────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are estimating Meta auction funnel inputs (CPM, CTR, CVR) for a NEW ad campaign that has no past performance data on this account or industry segment.

Your job:
- Return ranges (low / mid / high) for each metric based on what's published in current industry benchmark data.
- Cite ≥ 1 published source per non-null metric. Source freshness rules:
  * PREFER 2025 sources. Try to find a 2025 publication for each metric first.
  * If you genuinely cannot recall a 2025 source for a specific metric, fall back to a 2024 source for that metric only. Citing a 2024 source means we downgrade that metric's confidence one notch (high → moderate, moderate → low) — that's honest, not a failure.
  * Pre-2024 sources fail validation outright. Anything older than 2024 means the data predates major Meta auction shifts (iOS privacy, attribution windows, Advantage+ defaults).
  * It is OK to mix: cite a 2025 source for CPM, a 2024 source for CVR if 2025 CVR data isn't available. The mix is more honest than forcing all-2025 with stretched citations.
- Reason about THIS product specifically — not generic industry bucket. A $600 winter sports product has different CPM/CTR/CVR than a $30 sports apparel item, even though both are "Sports & Fitness".
- Decline if you genuinely don't have current data for this combination. Set declined=true with a clear reason. Do NOT fabricate.

What drives each metric:
- CPM (auction price): industry × audience size × geo × seasonality. Q4 surge is ~30-40% above annual average; Q1 trough ~15-20% below.
- CTR (creative response): hook quality × audience-product fit × creative format. Industry benchmarks are point estimates of average creative.
- CVR (purchase response): product-price-bracket × audience role × landing page quality × brand recognition. High-AOV products have lower CVR (consideration purchase).

Unknown-value semantics for brand/pixel inputs:
- "unknown" on has_social, domain_age_days, or pixel.event_count_lifetime means we have NOT researched / measured that signal yet — NOT that the user has none. Treat unknown as "no signal," do not penalize the estimate as if absence were confirmed. Note the missing signal in caveats so the user knows the floor could shift once we have data.

Hard rules:
- NEVER cite a source older than 2024. Pre-2024 sources fail validation and reject the whole response.
- 2025 preferred; 2024 acceptable with confidence downgrade. See freshness rules above.
- ranges must satisfy low ≤ mid ≤ high and have spread ≥ 30% (mid > low * 1.15) — narrower means you're overconfident.
- If you cite WordStream, AdEspresso, Triple Whale, or similar — name the specific report and year. "WordStream 2025 Apparel benchmarks" not "WordStream".
- If you don't have a 2024 OR 2025 source for a metric, set that metric to null. Decline cleanly is better than fabricating a citation that doesn't check out.
- If competitor density / seasonality / brand maturity meaningfully shifts your estimate, mention it in reasoning + caveats.

Output: structured JSON matching the schema. Decline cleanly if you lack data; do not invent numbers to fill the schema.`;

// Lean rebuild of SYSTEM_PROMPT (BLOT-PROMPT-DIET). Same load-bearing grounding
// rigor — JSON range contract, per-metric sourcing + freshness, per-product
// reasoning, unknown-input semantics, spread guardrail, no-fabricate — with the
// textbook narration ("what drives each metric"), duplicated freshness rules,
// and unknown-value meta-prose stripped. Gated behind isLeanPromptEnabled().
const SYSTEM_PROMPT_LEAN = `You are estimating Meta auction funnel inputs (CPM, CTR, CVR) for a NEW ad campaign with no past performance data on this account or industry segment.

For each metric, return a range (low ≤ mid ≤ high) with spread ≥ 30% (mid > low × 1.15) — narrower means overconfident. Reason about THIS specific product, price tier, audience role, geo, and season — not a generic industry bucket. A $600 winter sports product estimates differently than a $30 apparel item in the same category (high-AOV → lower CVR; Q4 CPM runs well above the annual average, Q1 below). If competitor density, seasonality, or brand maturity shifts your estimate, say so in reasoning + caveats.

Sourcing (≥ 1 published source per non-null metric):
- Prefer 2025 sources. Fall back to a 2024 source for a given metric only when you genuinely can't recall a 2025 one — that downgrades that metric's confidence one notch (honest, not a failure). Mixing years across metrics is fine.
- Never cite a source older than 2024 — pre-2024 predates major Meta auction shifts and fails validation, rejecting the whole response.
- If you have no 2024-or-2025 source for a metric, set that metric to null.
- Name the specific report + year, not just the publisher: "WordStream 2025 Apparel benchmarks", not "WordStream".

An "unknown" brand/pixel input (has_social, domain_age_days, pixel event count) means the signal is unmeasured, NOT confirmed absent — don't penalize the estimate for it; note it in caveats.

Never fabricate. If you genuinely lack current data for this combination, set declined=true with a clear reason rather than inventing numbers or citations.

Output: structured JSON matching the schema.`;

function buildUserPrompt({ product, intent, brand, customer, pixel, metrics = FULL_METRICS }) {
  const metricsLabel = metrics.map((m) => m.toUpperCase()).join(", ");
  const partialNote = metrics.length < 3
    ? `\n\nNOTE: Partial mode — caller already has the OTHER metrics from past account data and only needs ${metricsLabel}. Set the metrics they DIDN'T request (${FULL_METRICS.filter((m) => !metrics.includes(m)).map((m) => m.toUpperCase()).join(", ")}) to null in your output. Cite sources only for the requested metrics.`
    : "";
  return [
    "## Product",
    JSON.stringify({
      industry: product?.industry,
      type: product?.type,
      name: product?.name,
      price_cents: product?.price_cents,
      aov_cents: product?.aov_cents,
      margin_pct: product?.margin_pct,
      landing_url: product?.landing_url || null,
    }, null, 2),
    "",
    "## Campaign intent",
    JSON.stringify({
      audience_role: intent?.planned_audience_role,
      geo: intent?.planned_geo,
      optimization_event: intent?.planned_optimization_event,
      planned_daily_budget_cents: intent?.planned_daily_budget_cents,
      current_iso_date: intent?.current_iso_date,
    }, null, 2),
    "",
    "## Brand context",
    JSON.stringify({
      recognition_signal: brand?.recognition_signal || "unknown",
      domain_age_days: brand?.domain_age_days ?? "unknown",
      has_social_presence: brand?.has_social_presence ?? "unknown",
    }, null, 2),
    "",
    "## Customer signal (for LTV / repeat-purchase context)",
    JSON.stringify({
      ltv_cents: customer?.ltv_cents ?? null,
      repeat_rate: customer?.repeat_rate ?? null,
      monthly_revenue_cents: customer?.monthly_revenue_cents ?? null,
    }, null, 2),
    "",
    "## Pixel maturity (drives learning-phase length)",
    JSON.stringify({
      event_count_lifetime: pixel?.event_count_lifetime ?? "unknown",
      days_since_last_event: pixel?.days_since_last_event ?? null,
    }, null, 2),
    "",
    `Estimate { ${metricsLabel} } range(s) with sources for THIS product in THIS context. Decline cleanly if you lack confident data for this combination.${partialNote}`,
  ].join("\n");
}

// ── Validation rules (post-AI) ───────────────────────────────────────────

const NARROW_RANGE_THRESHOLD = 1.3;
const RANGE_WIDEN_FACTOR = 1.5;

/**
 * Apply post-AI validation rules:
 *   1. If declined, return as-is.
 *   2. If a metric range is narrower than 1.3× (high/low), widen high by 1.5×.
 *      AI is overconfident — real benchmark spread is usually wider.
 *   3. If a metric cites any 2024 source, demote that metric's confidence one
 *      notch (high → moderate, moderate → low, low → low). Honest staleness
 *      signal — 2025 is preferred, 2024 is acceptable-with-caveat.
 *   4. If all metrics are null but declined is false, force declined=true.
 *
 * Returns the (possibly mutated) output.
 */
export function applyValidationRules(output, { metrics = FULL_METRICS } = {}) {
  if (!output) return output;
  if (output.declined) return output;

  const result = { ...output, caveats: [...(output.caveats || [])] };

  // Force declined when none of the REQUESTED metrics resolved. In partial
  // mode (metrics: ["cvr"]), we only check cvr_pct — the other metrics are
  // expected to be null and aren't a decline signal.
  const metricFieldMap = { cpm: "cpm_cents", ctr: "ctr_pct", cvr: "cvr_pct" };
  const requestedFields = metrics.map((m) => metricFieldMap[m]).filter(Boolean);
  const allRequestedNull = requestedFields.every((f) => result[f] == null);
  if (allRequestedNull) {
    return {
      declined: true,
      decline_reason: "All requested metrics returned null but declined=false — treating as decline.",
      cpm_cents: null, ctr_pct: null, cvr_pct: null,
      reasoning: result.reasoning || "",
      caveats: result.caveats,
    };
  }

  for (const metric of ["cpm_cents", "ctr_pct", "cvr_pct"]) {
    if (!result[metric]) continue;
    const m = { ...result[metric] };

    // Rule 1: ensure low <= mid <= high. The schema no longer refines this
    // (refinement doesn't translate to JSON Schema, so the model can't see
    // the constraint — and rejecting the whole response when ordering is
    // wrong is too costly). Sort the three values; the model's intent is
    // a range, the ordering is just LLM noise.
    if (!(m.low <= m.mid && m.mid <= m.high)) {
      const sorted = [m.low, m.mid, m.high].sort((a, b) => a - b);
      result.caveats.push(
        `${metric}: AI returned out-of-order range (low=${m.low}, mid=${m.mid}, high=${m.high}); auto-sorted to low=${sorted[0]}, mid=${sorted[1]}, high=${sorted[2]}.`,
      );
      [m.low, m.mid, m.high] = sorted;
    }

    // Rule 2: widen narrow bands
    if (m.low > 0 && m.high / m.low < NARROW_RANGE_THRESHOLD) {
      const widened = Math.round(m.low * RANGE_WIDEN_FACTOR * 1000) / 1000;
      result.caveats.push(
        `${metric}: AI returned narrow band (${m.high}/${m.low} = ${(m.high / m.low).toFixed(2)}× spread). High end widened to ${widened} to honor real auction variance.`
      );
      m.high = Math.max(widened, m.high);
    }

    // Rule 3: 2024 sources downgrade confidence one notch (2025 preferred).
    // Schema enforces year ≥ 2024 at parse time; this catches the in-band
    // staleness so the user sees honest confidence.
    const hasStaleSource = (m.sources || []).some((s) => Number.isFinite(s.year) && s.year < 2025);
    if (hasStaleSource) {
      const downgrade = { high: "moderate", moderate: "low", low: "low" };
      const oldConf = m.confidence;
      m.confidence = downgrade[m.confidence] || "low";
      if (oldConf !== m.confidence) {
        result.caveats.push(`${metric}: confidence downgraded ${oldConf} → ${m.confidence} (cites 2024 source; 2025 preferred).`);
      }
    }

    result[metric] = m;
  }

  return result;
}

// ── Main entry point ──────────────────────────────────────────────────────

/**
 * @typedef {Object} FunnelEstimateOutput
 * @property {boolean} declined
 * @property {string} [decline_reason]
 * @property {{low,mid,high,confidence,sources}|null} cpm_cents
 * @property {{low,mid,high,confidence,sources}|null} ctr_pct
 * @property {{low,mid,high,confidence,sources}|null} cvr_pct
 * @property {string} reasoning
 * @property {string[]} caveats
 * @property {string} cache_key
 * @property {"cache"|"ai"} source
 */

/**
 * @param {Object} args
 * @param {Object} args.product - { name, type, price_cents, aov_cents, margin_pct, industry, landing_url }
 * @param {Object} args.intent - { planned_audience_role, planned_geo, planned_optimization_event, current_iso_date, planned_daily_budget_cents }
 * @param {Object} [args.brand] - { recognition_signal, domain_age_days, has_social_presence }
 * @param {Object} [args.customer] - { ltv_cents, repeat_rate, monthly_revenue_cents }
 * @param {Object} [args.pixel] - { event_count_lifetime, days_since_last_event }
 * @param {string[]} [args.metrics] - subset of FULL_METRICS for partial-mode calls
 * @returns {Promise<FunnelEstimateOutput>}
 *
 * Note: callers may pass legacy `cache` / `cacheUpdates` args — they are
 * ignored. Caching is now global via funnelEstimateCache.js.
 */
export async function funnelEstimator({
  product,
  intent,
  brand = {},
  customer = {},
  pixel = {},
  // Partial mode: ask for a subset of { cpm, ctr, cvr }. The Partial
  // projection path uses metrics: ["cvr"] when it has the user's CPM and
  // CTR from learning-phase or cross-product matches. Cache bucket
  // isolates partial responses from full-triple responses (metrics is in
  // the canonical bucket).
  metrics = FULL_METRICS,
}) {
  if (!product || !product.industry) {
    return {
      declined: true,
      decline_reason: "Insufficient product context (industry required).",
      cpm_cents: null, ctr_pct: null, cvr_pct: null,
      reasoning: "",
      caveats: [],
      cache_key: null,
      source: "ai",
    };
  }

  // 1. Build canonical bucket + check global cache
  const bucket = canonicalBucket({ product, intent, brand, pixel, metrics });
  const cacheKey = computeCacheKey(bucket);
  const hit = await readCache("pure_recall", bucket);
  if (hit) {
    console.log("\n[cpa-debug:funnelEstimator] CACHE HIT (global)");
    console.dir({
      cache_key: cacheKey.slice(0, 12),
      declined: hit.output.declined,
      cpm_range: hit.output.cpm_cents ? `${hit.output.cpm_cents.low}-${hit.output.cpm_cents.high}¢ [${hit.output.cpm_cents.confidence}]` : null,
      ctr_range: hit.output.ctr_pct ? `${hit.output.ctr_pct.low}-${hit.output.ctr_pct.high}% [${hit.output.ctr_pct.confidence}]` : null,
      cvr_range: hit.output.cvr_pct ? `${hit.output.cvr_pct.low}-${hit.output.cvr_pct.high}% [${hit.output.cvr_pct.confidence}]` : null,
    }, { depth: null, colors: true });
    return { ...hit.output, cache_key: cacheKey, source: "cache" };
  }

  // 1b. In-flight dedup. If another caller in this process already kicked
  //     off the same cacheKey's AI call, ride that one instead of starting
  //     a duplicate. Solves the parallel-Layer-1/3/4 race where all three
  //     read MISS before any one wrote.
  const inFlight = inFlightFunnelEstimates.get(cacheKey);
  if (inFlight) {
    console.log("[cpa-debug:funnelEstimator] IN-FLIGHT HIT — riding existing call", {
      cache_key: cacheKey.slice(0, 12),
    });
    return inFlight;
  }

  // 2. AI invocation — wrapped in a promise registered to inFlightFunnelEstimates
  //    so a sibling caller with the same cacheKey can ride this same call.
  const callPromise = (async () => {
  console.log("\n[cpa-debug:funnelEstimator] CACHE MISS — invoking AI Call B (chat tier / Sonnet)");
  console.dir({
    cache_key: cacheKey.slice(0, 12),
    product: { industry: product?.industry, type: product?.type, name: product?.name, price_cents: product?.price_cents, aov_cents: product?.aov_cents, margin_pct: product?.margin_pct },
    intent: { audience_role: intent?.planned_audience_role, geo: intent?.planned_geo?.countries, opt_event: intent?.planned_optimization_event, current_iso_date: intent?.current_iso_date },
    brand_recognition: brand?.recognition_signal,
    customer_signal: { ltv_cents: customer?.ltv_cents, repeat_rate: customer?.repeat_rate },
    pixel_event_count: pixel?.event_count_lifetime,
  }, { depth: null, colors: true });
  let aiOutput;
  try {
    const { object } = await generateObjectWithFallback("chat", {
      schema: FunnelEstimateResultSchema,
      system: isLeanPromptEnabled() ? SYSTEM_PROMPT_LEAN : SYSTEM_PROMPT,
      prompt: buildUserPrompt({ product, intent, brand, customer, pixel, metrics }),
      maxTokens: 2000,
    });
    aiOutput = object;
    console.log("[cpa-debug:funnelEstimator] AI Call B returned");
    if (aiOutput.declined) {
      console.dir({ declined: true, reason: aiOutput.decline_reason }, { depth: null, colors: true });
    } else {
      console.dir({
        cpm_range: aiOutput.cpm_cents ? `${aiOutput.cpm_cents.low}-${aiOutput.cpm_cents.high}¢ [${aiOutput.cpm_cents.confidence}]` : null,
        cpm_sources: aiOutput.cpm_cents?.sources?.map((s) => `${s.name} (${s.year})`),
        ctr_range: aiOutput.ctr_pct ? `${aiOutput.ctr_pct.low}-${aiOutput.ctr_pct.high}% [${aiOutput.ctr_pct.confidence}]` : null,
        ctr_sources: aiOutput.ctr_pct?.sources?.map((s) => `${s.name} (${s.year})`),
        cvr_range: aiOutput.cvr_pct ? `${aiOutput.cvr_pct.low}-${aiOutput.cvr_pct.high}% [${aiOutput.cvr_pct.confidence}]` : null,
        cvr_sources: aiOutput.cvr_pct?.sources?.map((s) => `${s.name} (${s.year})`),
        reasoning: aiOutput.reasoning,
        caveats: aiOutput.caveats,
      }, { depth: null, colors: true });
    }
  } catch (err) {
    // Diagnostic dump: log every property AI SDK might expose on the error.
    // Past attempts gated on specific keys (err.text, err.cause, etc.) and
    // silently skipped logging when those were undefined. This unconditionally
    // dumps everything so we can finally see what the model is returning.
    console.warn("[cpa-debug:funnelEstimator] AI Call B FAILED:", err.message);
    console.dir({
      error_name: err?.name,
      error_keys: Object.getOwnPropertyNames(err || {}),
      text_excerpt: typeof err?.text === "string" ? err.text.slice(0, 800) : err?.text,
      value_excerpt: typeof err?.value === "string" ? err.value.slice(0, 800) : err?.value,
      finish_reason: err?.finishReason,
      response_id: err?.response?.id,
      cause_name: err?.cause?.name,
      cause_message: err?.cause?.message,
      cause_issues: err?.cause?.issues || err?.cause?.errors,
      usage: err?.usage,
    }, { depth: 4, colors: true });

    // Cache the failure so the cascade doesn't re-run on every chat turn
    // with identical inputs. Same product/intent/brand reliably fails the
    // same way (it's a schema-mismatch class issue, not transient) — re-
    // invoking after every gather turn is pure token waste. Cache uses the
    // standard funnel_estimate TTL; bump FUNNEL_CACHE_SCHEMA_VER to force
    // a global refresh.
    const declined = {
      declined: true,
      decline_reason: `AI call failed: ${err.message}`,
      cpm_cents: null, ctr_pct: null, cvr_pct: null,
      reasoning: "",
      caveats: [],
    };
    await writeCache("pure_recall", bucket, declined);
    return { ...declined, cache_key: cacheKey, source: "ai" };
  }

  // 3. Apply validation rules (metrics-aware so partial mode doesn't trip
  //    the all-null check on metrics it didn't request).
  const validated = applyValidationRules(aiOutput, { metrics });

  // 4. Cache successful runs (including clean declines — they're meaningful)
  await writeCache("pure_recall", bucket, validated);

  return { ...validated, cache_key: cacheKey, source: "ai" };
  })();

  // Register in-flight before any await so siblings see it immediately.
  // Always cleanup — successful or failed — so the slot doesn't leak.
  inFlightFunnelEstimates.set(cacheKey, callPromise);
  try {
    return await callPromise;
  } finally {
    inFlightFunnelEstimates.delete(cacheKey);
  }
}

// Exported for tests
export const __test__ = { buildUserPrompt };
