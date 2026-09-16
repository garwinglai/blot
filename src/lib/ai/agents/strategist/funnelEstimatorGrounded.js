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
 * but verifiable. Cached globally by canonical bucket (7-day TTL) so most
 * turns hit cache — see funnelEstimateCache.js.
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

import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { getTavilyClient } from "@/services/tavily";
import { recordWebSearchUsage } from "@/lib/billing/credits";
import {
  FunnelEstimateResultSchema,
  applyValidationRules,
} from "./funnelEstimator";
import {
  canonicalBucket,
  computeCacheKey,
  readCache,
  writeCache,
} from "./funnelEstimateCache";

// ── Authority scoring (parallel to webSearch.js) ────────────────────────
const META_OFFICIAL_DOMAINS = ["facebook.com/business", "developers.facebook.com", "meta.com/business", "about.fb.com"];
const INDUSTRY_PUB_DOMAINS = ["searchengineland.com", "marketingdive.com", "adweek.com", "thinkwithgoogle.com", "shopify.com/blog", "hubspot.com"];
// Publishers that put out Meta ad benchmarks. They sell tools or services, so they rank below
// Meta and the trade press, but a search restricted to the first two lists found almost nothing
// for most segments and fell through to the model's memory.
const COMMERCIAL_INTEREST_DOMAINS = [
  "wordstream.com", "localiq.com", "adespresso.com", "triplewhale.com", "northbeam.io", "klaviyo.com",
  "common-thread.com", "hawkemedia.com", "revealbot.com", "bir.ch", "databox.com", "unbounce.com",
  "varos.com", "lebesgue.io", "superads.ai", "adamigo.ai",
];

function scoreAuthority(url = "") {
  const u = url.toLowerCase();
  if (META_OFFICIAL_DOMAINS.some((d) => u.includes(d))) return 100;
  if (INDUSTRY_PUB_DOMAINS.some((d) => u.includes(d))) return 70;
  if (COMMERCIAL_INTEREST_DOMAINS.some((d) => u.includes(d))) return 50;
  return 30;
}

// ── Search query builder ────────────────────────────────────────────────
// One combined query is faster + cheaper than three separate (Tavily charges
// per search). Tavily's advanced search returns mixed authority results we
// filter post-hoc.
//
// Query specificity matters: a query of just "Sports industry CPM 2025"
// returns broad category averages that inflate CVR estimates for high-AOV
// products. Adding audience role, optimization event, AOV tier, and the
// CURRENT YEAR pulls more targeted articles into the Tavily result set.
function buildBenchmarkQuery({ product, intent }) {
  const parts = [];
  if (product?.industry) parts.push(product.industry);

  if (product?.type && product.type !== "physical_product") parts.push(product.type);
  const physical = !product?.type || product.type === "physical_product";

  // Price/AOV tier — premium products have different benchmarks than impulse buys.
  // Use the higher of price_cents or aov_cents so high-AOV bundles aren't missed.
  //
  // The magnet phrases below are the *exact terms* DTC benchmark publishers use
  // in article titles and headers ("considered purchase", "high-ticket $500+",
  // "luxury", etc.). Tavily's semantic search matches more accurately on these
  // anchors than on exact dollar amounts ($749.95 would over-narrow and miss
  // articles that say "products over $500" or "high-AOV DTC").
  //
  // Business-model-agnostic: a $500/mo SaaS hits the same tier as a $500
  // snowboard. For SaaS-specific magnets later (MRR, ARR, enterprise sales
  // cycle), branch on product.type AND tier.
  // These anchors are online-store terms, so a subscription or a service searched with them
  // pulled store benchmarks. Only a physical product gets them.
  const aovOrPrice = Math.max(product?.aov_cents || 0, product?.price_cents || 0);
  if (physical && aovOrPrice >= 100000) parts.push("luxury high-ticket $1000+ AOV high-consideration");
  else if (physical && aovOrPrice >= 20000) parts.push("high-ticket $500+ AOV considered purchase");
  else if (physical && aovOrPrice >= 7500) parts.push("$100+ AOV DTC");
  else if (physical && aovOrPrice >= 2500) parts.push("sub-$100 DTC");

  // Audience role meaningfully shifts CTR + CVR. Retention/retargeting
  // benchmarks differ ~2-5x from cold prospecting.
  // Pricing sends "cold"; this only matched "prospecting", so cold never reached the search.
  if (intent?.planned_audience_role === "retention") parts.push("retargeting retention");
  else if (["cold", "prospecting"].includes(intent?.planned_audience_role)) parts.push("cold prospecting");

  // Optimization event — purchase-optimized campaigns have different CVR
  // benchmarks than lead-gen or traffic.
  // Pricing sends "LEAD"; this only matched "LEAD_GENERATION", so a lead campaign searched
  // for generic conversion rates and could come back with a purchase rate.
  if (intent?.planned_optimization_event === "PURCHASE") parts.push("purchase conversion");
  else if (["LEAD", "LEAD_GENERATION"].includes(intent?.planned_optimization_event)) parts.push("lead generation signup conversion rate");

  // Use the CURRENT YEAR (from intent.current_iso_date when available, else
  // wall clock). Was hardcoded to "2025" — that fixed string biased Tavily
  // toward older articles. Meta auction dynamics shift quarterly so freshness
  // is critical.
  const currentYear = resolveCurrentYear(intent?.current_iso_date);
  parts.push(`Meta Facebook ads CPM CTR conversion rate benchmarks ${currentYear}`);

  return parts.join(" ");
}

function resolveCurrentYear(isoDate) {
  if (isoDate) {
    const d = new Date(isoDate);
    if (!Number.isNaN(d.getTime())) return d.getFullYear();
  }
  return new Date().getFullYear();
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
    // `days` only filters news searches, so a general search was never recency-bound.
    // startDate applies to every topic.
    const startDate = new Date(Date.now() - Math.min(recencyMonths, 60) * 30 * 86400000).toISOString().slice(0, 10);
    const response = await client.search(query, {
      maxResults: 8,
      searchDepth: "advanced",
      includeAnswer: false,
      startDate,
    });

    // Debited here rather than at the caller because this runs TWICE on the
    // two-pass fallback (thin current-year results retry with the prior year),
    // and both passes are real Tavily charges. Metering the caller would bill one
    // search for two. Runs inside runBlot's scope via computeBudgetRecommendation.
    await recordWebSearchUsage({ searches: 1, depth: "advanced", via: "cpa_grounding" });

    const raw = response?.results ?? [];
    const annotated = raw
      .map((r) => ({
        title: r.title || "",
        url: r.url || "",
        snippet: (r.content || "").slice(0, 600),
        authority_score: scoreAuthority(r.url || ""),
        // The SDK names it publishedDate; reading published_date left every date blank.
        published: r.publishedDate || r.published_date || null,
      }))
      // Drop low-authority general blog spam
      .filter((r) => r.authority_score >= 50)
      // Highest authority first
      .sort((a, b) => b.authority_score - a.authority_score)
      .slice(0, 6);
    return annotated;
  } catch (err) {
    console.warn("[cpa-debug:funnelEstimatorGrounded] Tavily search failed:", err.message);
    return [];
  }
}

// ── AI prompt ───────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `You are estimating Meta auction funnel inputs (CPM, CTR, CVR) for a NEW ad campaign.

You receive real search results fetched for this segment and synthesize ranges from those specific sources.

Your job:
- Read the [FETCHED SOURCES] block carefully. These are real URLs with real content.
- Extract CPM, CTR, CVR ranges that are SPECIFICALLY supported by what's in those snippets.
- For every source, put the page's URL in its url field exactly as given in [FETCHED SOURCES]. A source without one of those URLs is dropped, and a metric left with no sources is dropped with it.

What each metric means, because the cost per result is computed as CPM / (CTR x CVR):
- CPM: cost per 1,000 impressions.
- CTR: link click-through rate, link clicks divided by impressions. Sources that report "CTR (all)" count every click on the ad and run well above link CTR: use link CTR, or say in caveats how you adjusted.
- CVR: the campaign's optimization event per link click. For a lead campaign that is a lead or signup per click, for a sales campaign a purchase per click. A purchase rate is not a lead rate.
- If the fetched sources don't contain enough specific data for the user's segment, decline. Better honesty than fabrication.

Unknown-value semantics for brand/pixel inputs:
- "unknown" on has_social, domain_age_days, or pixel.event_count_lifetime means we have NOT researched / measured that signal yet — NOT that the user has none. Treat unknown as "no signal," do not penalize the estimate as if absence were confirmed. Note the missing signal in caveats so the user knows the floor could shift once we have data.

Hard rules:
- FRESHNESS: Meta auction dynamics shift quarterly (algorithm updates, iOS privacy, attribution-window changes, Advantage+ rollouts). Prefer sources from the CURRENT calendar year first. Accept sources from the prior calendar year only when no current-year data exists for that metric. Reject anything older than the prior year — those numbers predate major Meta shifts.
- The "year" field in your sources output reflects the source publication year. Use it honestly — do not relabel a 2024 source as 2025.
- Do NOT invent numbers. Every range value must trace to specific content in the fetched snippets.
- If you can find CPM data but not CTR/CVR (or vice versa), return only the metrics you can ground. Set the others to null.
- Ranges must satisfy low ≤ mid ≤ high and have spread ≥ 30%.

CATEGORY-AVERAGE BIAS (critical for premium products):
- Broad category benchmarks (e.g. WordStream's "Sports & Recreation CVR 5.48%", Triple Whale's "overall Meta CVR 1.6%") blend high-volume impulse-priced items with high-AOV considered purchases. They are NOT representative of $500+ products.
- When the fetched sources only contain category-level data AND the product is high-AOV ($500+ in price_cents OR aov_cents), set the high end of CVR significantly BELOW the cited category average. A reasonable adjustment: ~30-50% of the category mean. Cite this explicitly in reasoning ("Category CVR of 5.48% blends all price tiers; for a $750 product we model the ceiling at ~2%").
- For CTR, premium considered purchases under-perform broad category averages by 20-40% — apply similar downward adjustment when category-level is the only available data.
- This is honest discounting, not fabrication. Surface the adjustment in caveats so the user understands the source-to-estimate gap.

Reason about THIS product specifically — price tier, audience role (retention vs cold), brand recognition, season, and pixel maturity all matter.

Output: structured JSON matching the schema. Decline cleanly if sources don't support a confident range; do not invent.`;

function buildUserPrompt({ product, intent, brand, customer, pixel, fetchedSources }) {
  // Format has_social as tri-state. Boolean true/false are real signals;
  // "unknown" means we haven't researched, not that they have none.
  const socialLabel = brand?.has_social_presence === true || brand?.has_social_presence === "yes"
    ? "yes"
    : brand?.has_social_presence === false || brand?.has_social_presence === "no"
    ? "no"
    : "unknown (not researched)";
  const domainAgeLabel = Number.isFinite(brand?.domain_age_days)
    ? `${brand.domain_age_days} days`
    : "unknown (not researched)";
  const pixelEventsLabel = Number.isFinite(pixel?.event_count_lifetime)
    ? `${pixel.event_count_lifetime}`
    : "unknown (not measured)";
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
    `  has social: ${socialLabel}`,
    `  domain age: ${domainAgeLabel}`,
    "",
    "Customer:",
    `  LTV: ${customer?.ltv_cents ? "$" + (customer.ltv_cents / 100).toFixed(2) : "unknown"}`,
    `  repeat rate: ${customer?.repeat_rate != null ? customer.repeat_rate + "%" : "unknown"}`,
    "",
    "Pixel:",
    `  lifetime events: ${pixelEventsLabel}`,
    "",
    fetchedSources,
    "",
    "Synthesize { CPM, CTR, CVR } ranges grounded in the fetched sources above. Cite the actual URLs you drew from. Decline cleanly if the fetched content doesn't support confident ranges for this segment.",
  ].join("\n");
}

// ── Grounding check ─────────────────────────────────────────────────────
const sameUrl = (a, b) => String(a || "").trim().replace(/\/+$/, "").toLowerCase() === String(b || "").trim().replace(/\/+$/, "").toLowerCase();

/**
 * Each metric keeps only the sources whose url is a page that was fetched. A metric with none
 * left is dropped, and a CPA needs all three, so the estimate declines rather than passing a
 * remembered number off as a searched one. Pure.
 */
export function keepGroundedSources(estimate, fetchedUrls = []) {
  if (!estimate || estimate.declined) return estimate;
  const out = { ...estimate };
  const unbacked = [];
  for (const key of ["cpm_cents", "ctr_pct", "cvr_pct"]) {
    const metric = out[key];
    if (!metric) continue;
    const grounded = (metric.sources || []).filter((s) => s?.url && fetchedUrls.some((u) => sameUrl(u, s.url)));
    if (grounded.length) out[key] = { ...metric, sources: grounded };
    else { out[key] = null; unbacked.push(key.split("_")[0].toUpperCase()); }
  }
  if (!out.cpm_cents || !out.ctr_pct || !out.cvr_pct) {
    const missing = unbacked.length ? unbacked.join(", ") : "a metric";
    return { ...out, declined: true, decline_reason: `The fetched pages didn't back ${missing}.` };
  }
  return out;
}

// ── Main entry point ────────────────────────────────────────────────────

// Tavily recency window. 9 months is the sweet spot: captures annual benchmark
// reports (published Jan–Mar) AND quarterly DTC updates (Triple Whale, Wordstream
// refresh quarterly), without pulling in 1-year-stale articles that predate
// recent Meta shifts. 12 months pulled too much stale content; 6 months
// missed annual reports.
const RECENCY_MONTHS = 9;

/**
 * @typedef {import("./funnelEstimator").FunnelEstimateOutput & { fetched_url_count?: number }} GroundedFunnelEstimate
 */

/**
 * Note: callers may pass legacy `cache` / `cacheUpdates` args — they are
 * ignored. Caching is now global via funnelEstimateCache.js.
 */
export async function funnelEstimatorGrounded({
  product, intent, brand = {}, customer = {}, pixel = {},
}) {
  if (!product?.industry) {
    return {
      declined: true,
      decline_reason: "Insufficient product context (industry required).",
      cpm_cents: null, ctr_pct: null, cvr_pct: null,
      reasoning: "", caveats: [],
    };
  }

  // 1. Build canonical bucket + check global cache
  const bucket = canonicalBucket({ product, intent, brand, pixel });
  const cacheKey = computeCacheKey(bucket);
  const hit = await readCache("grounded", bucket);
  if (hit) {
    console.log("\n[cpa-debug:funnelEstimatorGrounded] CACHE HIT (global)");
    console.dir({
      cache_key: cacheKey.slice(0, 12),
      declined: hit.output.declined,
      fetched_url_count: hit.output.fetched_url_count || 0,
    }, { depth: null, colors: true });
    return { ...hit.output, cache_key: cacheKey, source: "cache" };
  }

  // 2. Fetch sources from Tavily (the grounding step).
  //
  // Two-pass fallback: if the current-year query returns <2 authority-filtered
  // results, retry with the prior year. Reasoning: very-current benchmark
  // articles can be sparse mid-year (annual reports drop Jan–Mar). Falling
  // back to last year's data is still useful — better than 1 source or a
  // decline. Caveats in the AI output will note the staleness.
  const currentYear = resolveCurrentYear(intent?.current_iso_date);
  const query = buildBenchmarkQuery({ product, intent });
  console.log("\n[cpa-debug:funnelEstimatorGrounded] Tavily search starting");
  console.dir({ query, recency_months: RECENCY_MONTHS, year: currentYear }, { depth: null, colors: true });
  let sources = await fetchBenchmarkSources({ query, recencyMonths: RECENCY_MONTHS });
  console.log(`[cpa-debug:funnelEstimatorGrounded] Tavily returned ${sources.length} authority-filtered results`);

  if (sources.length < 2) {
    const fallbackQuery = query.replace(String(currentYear), String(currentYear - 1));
    if (fallbackQuery !== query) {
      console.log("[cpa-debug:funnelEstimatorGrounded] thin results — retrying with prior year");
      console.dir({ fallback_query: fallbackQuery, recency_months: RECENCY_MONTHS + 12 }, { depth: null, colors: true });
      // Widen recency to 21 months for the fallback so we actually capture
      // last year's annual reports.
      const fallbackSources = await fetchBenchmarkSources({
        query: fallbackQuery,
        recencyMonths: RECENCY_MONTHS + 12,
      });
      // Merge unique URLs; current-year results stay first (higher priority).
      const seen = new Set(sources.map((s) => s.url));
      for (const s of fallbackSources) {
        if (!seen.has(s.url)) {
          sources.push(s);
          seen.add(s.url);
        }
      }
      console.log(`[cpa-debug:funnelEstimatorGrounded] After fallback merge: ${sources.length} sources`);
    }
  }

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
    await writeCache("grounded", bucket, declined);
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
      prompt: buildUserPrompt({ product, intent, brand, customer, pixel, fetchedSources: fetchedBlock }),
      maxTokens: 2500,
    });
    aiOutput = object;
  } catch (err) {
    console.warn("[cpa-debug:funnelEstimatorGrounded] AI call failed:", err.message);
    // Same diagnostic dump as funnelEstimator — without this, the message
    // "did not match schema" is unactionable. Surfaces err.text (raw model
    // output), cause (Zod issues), finishReason, usage.
    console.dir({
      error_name: err?.name,
      error_keys: Object.getOwnPropertyNames(err || {}),
      text_excerpt: typeof err?.text === "string" ? err.text.slice(0, 800) : err?.text,
      value_excerpt: typeof err?.value === "string" ? err.value.slice(0, 800) : err?.value,
      finish_reason: err?.finishReason,
      cause_name: err?.cause?.name,
      cause_message: err?.cause?.message,
      cause_issues: err?.cause?.issues || err?.cause?.errors,
      usage: err?.usage,
    }, { depth: 4, colors: true });

    const declinedResult = {
      declined: true,
      decline_reason: `Grounded AI call failed: ${err.message}`,
      cpm_cents: null, ctr_pct: null, cvr_pct: null,
      reasoning: "", caveats: [], fetched_url_count: sources.length,
    };
    // Cache the failure to avoid burning Tavily + AI synthesis credits
    // re-running the same inputs every chat turn. Standard TTL applies;
    // bump FUNNEL_CACHE_SCHEMA_VER to force a global refresh.
    await writeCache("grounded", bucket, declinedResult);
    return { ...declinedResult, cache_key: cacheKey, source: "fresh" };
  }

  // 4. Post-AI validation (range widening, decline-on-empty), then hold every citation to a
  //    page that was actually fetched, or the number is the model's memory with a link on it.
  const validated = keepGroundedSources(applyValidationRules(aiOutput), sources.map((s) => s.url));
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
  await writeCache("grounded", bucket, result);

  return { ...result, cache_key: cacheKey, source: "fresh" };
}

export const __test__ = {
  buildBenchmarkQuery,
  fetchBenchmarkSources,
  formatFetchedSources,
  scoreAuthority,
  buildUserPrompt,
};
