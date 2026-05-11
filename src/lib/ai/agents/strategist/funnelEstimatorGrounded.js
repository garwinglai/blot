/**
 * AI Call B (grounded) — funnel estimator with web-search grounding.
 *
 * Why: pure-recall AI Call B (funnelEstimator.js) cites sources from training
 * data — citations look real but cannot be verified. When that call declines
 * (no 2025+ data confidence) we previously fell through to fabricated playbook
 * benchmarks, which were seeded from web data once and never refreshed.
 *
 * This module is the LAST cascade step before no_projection. It:
 *   1. Runs 1-3 Tavily searches for benchmarks matching the user's segment.
 *   2. Filters results to 2025+ publication, ranks by authority score
 *      (Meta-official > industry_pub > commercial_interest).
 *   3. Injects fetched URLs + snippets into the AI prompt as [FETCHED SOURCES].
 *   4. AI synthesizes CPM/CTR/CVR ranges grounded in those specific results.
 *      Sources cited become URLs the user can click to verify.
 *   5. Same Zod schema validation + post-AI rules as funnelEstimator.
 *
 * Trade-off vs pure recall: ~5-15s slower (Tavily round-trip + AI synthesis)
 * but verifiable. Cached by hashed key (7-day TTL) so most turns hit cache.
 *
 * Position in cascade:
 *   1. calibrated past Meta CPA
 *   2. AI Call A (relevance match)
 *   3. AI Call B pure recall (FAST — funnelEstimator.js)
 *   4. AI Call B grounded (THIS — funnelEstimatorGrounded.js)  ← LAST FALLBACK
 *   5. null → no_projection (Blot asks user)
 *
 * Static playbooks are deprecated (kept in /playbooks/* but not in cascade).
 */

import { createHash } from "crypto";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { getTavilyClient } from "@/services/tavily";
import {
  HASHED_CACHE_TTL,
  readHashedCache,
  buildHashedCacheEntry,
} from "./contextCache";
import {
  FunnelEstimateResultSchema,
  applyValidationRules,
  __test__ as estimatorBuckets,
} from "./funnelEstimator";

// ── Authority scoring (parallel to webSearch.js) ────────────────────────
const META_OFFICIAL_DOMAINS = ["facebook.com/business", "developers.facebook.com", "meta.com/business", "about.fb.com"];
const INDUSTRY_PUB_DOMAINS = ["searchengineland.com", "marketingdive.com", "adweek.com", "thinkwithgoogle.com", "shopify.com/blog", "hubspot.com"];
const COMMERCIAL_INTEREST_DOMAINS = ["wordstream.com", "adespresso.com", "triplewhale.com", "northbeam.io", "klaviyo.com", "common-thread.com", "hawkemedia.com"];

function scoreAuthority(url = "") {
  const u = url.toLowerCase();
  if (META_OFFICIAL_DOMAINS.some((d) => u.includes(d))) return 100;
  if (INDUSTRY_PUB_DOMAINS.some((d) => u.includes(d))) return 70;
  if (COMMERCIAL_INTEREST_DOMAINS.some((d) => u.includes(d))) return 50;
  return 30;
}

// ── Cache key ───────────────────────────────────────────────────────────
// Same dimensions as funnelEstimator but distinct namespace so grounded vs
// recall results don't collide. Also keyed by recency window so a forced
// refresh (web search re-run) bypasses cache.
function computeGroundedCacheKey({ product, intent, brand, recencyMonths }) {
  const dims = {
    industry: product?.industry || "",
    type: product?.type || "",
    price_bucket: estimatorBuckets.bucketPrice(product?.price_cents || 0),
    aov_bucket: estimatorBuckets.bucketPrice(product?.aov_cents || product?.price_cents || 0),
    audience_role: intent?.planned_audience_role || "",
    geo: (intent?.planned_geo?.countries || []).slice().sort().join(","),
    opt_event: intent?.planned_optimization_event || "",
    season: estimatorBuckets.seasonQuarter(intent?.current_iso_date),
    brand_recognition: brand?.recognition_signal || "unknown",
    recency_months: recencyMonths,
  };
  return createHash("sha256").update(JSON.stringify(dims)).digest("hex");
}

// ── Search query builder ────────────────────────────────────────────────
// One combined query is faster + cheaper than three separate (Tavily charges
// per search). Tavily's advanced search returns mixed authority results we
// filter post-hoc.
function buildBenchmarkQuery({ product, intent }) {
  const parts = [];
  if (product?.industry) parts.push(product.industry);
  if (product?.type && product.type !== "physical_product") parts.push(product.type);
  // Price tier — premium products have different benchmarks than impulse buys.
  const priceBucket = estimatorBuckets.bucketPrice(product?.price_cents || 0);
  if (priceBucket === "200_1000" || priceBucket === "1000_plus") parts.push("premium price");
  parts.push("Meta Facebook ads CPM CTR conversion rate benchmarks 2025");
  return parts.join(" ");
}

// ── Format fetched results for AI prompt injection ──────────────────────
function formatFetchedSources(results) {
  if (!results.length) return "[FETCHED SOURCES]: none — Tavily returned no 2025+ benchmark results.";
  const lines = ["[FETCHED SOURCES — these are real URLs Tavily fetched, ground your ranges in these specific results]"];
  results.forEach((r, i) => {
    lines.push("");
    lines.push(`Source ${i + 1}: ${r.title}`);
    lines.push(`URL: ${r.url}`);
    lines.push(`Authority: ${r.authority_score >= 70 ? "high" : r.authority_score >= 50 ? "moderate (commercial interest)" : "low"}`);
    if (r.published) lines.push(`Published: ${r.published}`);
    lines.push(`Snippet: ${r.snippet}`);
  });
  return lines.join("\n");
}

// ── Tavily search wrapper ───────────────────────────────────────────────
async function fetchBenchmarkSources({ query, recencyMonths }) {
  try {
    const client = getTavilyClient();
    const days = Math.min(recencyMonths * 30, 1825);
    const response = await client.search(query, {
      maxResults: 6,
      searchDepth: "advanced",
      includeAnswer: false,
      days,
    });
    const raw = response?.results ?? [];
    const annotated = raw
      .map((r) => ({
        title: r.title || "",
        url: r.url || "",
        snippet: (r.content || "").slice(0, 600),
        authority_score: scoreAuthority(r.url || ""),
        published: r.published_date || null,
      }))
      // Drop low-authority general blog spam
      .filter((r) => r.authority_score >= 50)
      // Highest authority first
      .sort((a, b) => b.authority_score - a.authority_score)
      .slice(0, 4);
    return annotated;
  } catch (err) {
    console.warn("[cpa-debug:funnelEstimatorGrounded] Tavily search failed:", err.message);
    return [];
  }
}

// ── AI prompt ───────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `You are estimating Meta auction funnel inputs (CPM, CTR, CVR) for a NEW ad campaign.

The previous AI estimator (pure-recall) declined or failed. You are the GROUNDED fallback — you receive real fetched search results from Tavily and synthesize ranges from those specific sources.

Your job:
- Read the [FETCHED SOURCES] block carefully. These are real URLs with real content.
- Extract CPM, CTR, CVR ranges that are SPECIFICALLY supported by what's in those snippets.
- Cite the actual URLs you used as sources (not just publisher names).
- If the fetched sources don't contain enough specific data for the user's segment, decline. Better honesty than fabrication.

Hard rules:
- Sources MUST be from 2025 or later. If the fetched sources are older, decline that metric (set null) or decline the whole call.
- The "name" field in your sources output should be the publisher name. The "year" must be 2025+.
- Do NOT invent numbers. Every range value must trace to specific content in the fetched snippets.
- If you can find CPM data but not CTR/CVR (or vice versa), return only the metrics you can ground. Set the others to null.
- ranges must satisfy low ≤ mid ≤ high and have spread ≥ 30%.
- Reason about THIS product specifically — premium price tiers ($200+) have different funnel mechanics than impulse buys.

Output: structured JSON matching the schema. Decline cleanly if sources don't support a confident range; do not invent.`;

function buildUserPrompt({ product, intent, brand, customer, fetchedSources }) {
  return [
    "Product:",
    `  industry: ${product?.industry || "?"}`,
    `  type: ${product?.type || "?"}`,
    `  price: $${((product?.price_cents || 0) / 100).toFixed(2)}`,
    `  AOV: $${((product?.aov_cents || product?.price_cents || 0) / 100).toFixed(2)}`,
    `  margin: ${product?.margin_pct ?? "?"}%`,
    "",
    "Intent:",
    `  audience: ${intent?.planned_audience_role || "?"}`,
    `  geo: ${(intent?.planned_geo?.countries || []).join(", ") || "?"}`,
    `  optimization: ${intent?.planned_optimization_event || "?"}`,
    `  current date: ${intent?.current_iso_date || "?"}`,
    "",
    "Brand:",
    `  recognition: ${brand?.recognition_signal || "unknown"}`,
    `  has social: ${brand?.has_social_presence ? "yes" : "no"}`,
    "",
    "Customer:",
    `  LTV: ${customer?.ltv_cents ? "$" + (customer.ltv_cents / 100).toFixed(2) : "unknown"}`,
    `  repeat rate: ${customer?.repeat_rate != null ? customer.repeat_rate + "%" : "unknown"}`,
    "",
    fetchedSources,
    "",
    "Synthesize { CPM, CTR, CVR } ranges grounded in the fetched sources above. Cite the actual URLs you drew from. Decline cleanly if the fetched content doesn't support confident ranges for this segment.",
  ].join("\n");
}

// ── Main entry point ────────────────────────────────────────────────────

const RECENCY_MONTHS = 12;

/**
 * @typedef {import("./funnelEstimator").FunnelEstimateOutput & { fetched_url_count?: number }} GroundedFunnelEstimate
 */

export async function funnelEstimatorGrounded({
  product, intent, brand = {}, customer = {}, pixel = {},
  cache, cacheUpdates,
}) {
  if (!product?.industry) {
    return {
      declined: true,
      decline_reason: "Insufficient product context (industry required).",
      cpm_cents: null, ctr_pct: null, cvr_pct: null,
      reasoning: "", caveats: [],
    };
  }

  // 1. Cache lookup
  const cacheKey = computeGroundedCacheKey({ product, intent, brand, recencyMonths: RECENCY_MONTHS });
  const cached = readHashedCache(cache, "funnel_estimate_grounded", cacheKey, HASHED_CACHE_TTL.funnel_estimate);
  if (cached) {
    console.log("\n[cpa-debug:funnelEstimatorGrounded] CACHE HIT");
    console.dir({
      cache_key: cacheKey.slice(0, 12),
      declined: cached.declined,
      fetched_url_count: cached.fetched_url_count || 0,
    }, { depth: null, colors: true });
    return { ...cached, cache_key: cacheKey, source: "cache" };
  }

  // 2. Fetch sources from Tavily (the grounding step)
  const query = buildBenchmarkQuery({ product, intent });
  console.log("\n[cpa-debug:funnelEstimatorGrounded] Tavily search starting");
  console.dir({ query, recency_months: RECENCY_MONTHS }, { depth: null, colors: true });
  const sources = await fetchBenchmarkSources({ query, recencyMonths: RECENCY_MONTHS });
  console.log(`[cpa-debug:funnelEstimatorGrounded] Tavily returned ${sources.length} authority-filtered results`);

  // If no sources passed the authority filter, decline immediately rather
  // than asking AI to synthesize from nothing.
  if (sources.length === 0) {
    const declined = {
      declined: true,
      decline_reason: "No authoritative 2025+ benchmark sources available for this segment.",
      cpm_cents: null, ctr_pct: null, cvr_pct: null,
      reasoning: `Tavily search "${query}" returned no high-authority results in the past ${RECENCY_MONTHS} months.`,
      caveats: ["Web grounding fallback exhausted — falling through to no_projection."],
      fetched_url_count: 0,
    };
    if (cacheUpdates) {
      cacheUpdates.funnel_estimate_grounded = buildHashedCacheEntry(cacheKey, declined);
    }
    return { ...declined, cache_key: cacheKey, source: "fresh" };
  }

  // 3. AI synthesis grounded in fetched sources
  console.log("[cpa-debug:funnelEstimatorGrounded] Invoking AI synthesis (chat tier / Sonnet)");
  let aiOutput;
  try {
    const fetchedBlock = formatFetchedSources(sources);
    const { object } = await generateObjectWithFallback("chat", {
      schema: FunnelEstimateResultSchema,
      system: SYSTEM_PROMPT,
      prompt: buildUserPrompt({ product, intent, brand, customer, fetchedSources: fetchedBlock }),
      maxTokens: 2500,
    });
    aiOutput = object;
  } catch (err) {
    console.warn("[cpa-debug:funnelEstimatorGrounded] AI call failed:", err.message);
    return {
      declined: true,
      decline_reason: `Grounded AI call failed: ${err.message}`,
      cpm_cents: null, ctr_pct: null, cvr_pct: null,
      reasoning: "", caveats: [], fetched_url_count: sources.length,
    };
  }

  // 4. Post-AI validation (range widening, decline-on-empty)
  const validated = applyValidationRules(aiOutput);
  const result = { ...validated, fetched_url_count: sources.length, fetched_urls: sources.map((s) => s.url) };

  console.log("[cpa-debug:funnelEstimatorGrounded] AI synthesis returned");
  if (result.declined) {
    console.dir({ declined: true, reason: result.decline_reason, fetched: sources.length }, { depth: null, colors: true });
  } else {
    console.dir({
      cpm_range: result.cpm_cents ? `${result.cpm_cents.low}-${result.cpm_cents.high}¢` : null,
      ctr_range: result.ctr_pct ? `${result.ctr_pct.low}-${result.ctr_pct.high}%` : null,
      cvr_range: result.cvr_pct ? `${result.cvr_pct.low}-${result.cvr_pct.high}%` : null,
      fetched_url_count: sources.length,
    }, { depth: null, colors: true });
  }

  // 5. Cache (including declines — Tavily call cost matters too)
  if (cacheUpdates) {
    cacheUpdates.funnel_estimate_grounded = buildHashedCacheEntry(cacheKey, result);
  }

  return { ...result, cache_key: cacheKey, source: "fresh" };
}

export const __test__ = {
  computeGroundedCacheKey,
  buildBenchmarkQuery,
  formatFetchedSources,
  scoreAuthority,
};
