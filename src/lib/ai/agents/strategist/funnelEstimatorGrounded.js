/**
 * AI Call B (grounded): CPM, CTR and CVR synthesized from benchmark pages fetched now.
 *
 * Campaign pricing's estimator (funnelProjection searches this first and falls back to the
 * model's memory only when it can't back all three), and the plan-build cascade's last step.
 *
 *   1. Two short searches, cost (CPM, CTR) and conversion (CVR), each on benchmark
 *      publishers first and the open web when they're thin, with the prior year retried
 *      when the current one returns under two pages.
 *   2. Every page goes to the model with its authority labelled and its full excerpt.
 *   3. The model synthesizes ranges and cites each page's URL.
 *   4. keepGroundedSources drops any citation to a page that wasn't fetched, and an
 *      unbacked metric declines, so a remembered number never passes as a searched one.
 *
 * Cached globally by canonical bucket for 7 days (funnelEstimateCache.js), declines included,
 * so a segment pays for its searches once a week.
 */

import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { getTavilyClient } from "@/services/tavily";
import { recordWebSearchUsage } from "@/lib/billing/credits";
import {
  FunnelEstimateResultSchema,
  applyValidationRules,
} from "./funnelEstimator";
import {
  METRIC_FIELDS,
  NULL_METRICS,
  metricsForEvent,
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

// ── Search queries ──────────────────────────────────────────────────────
// Two short queries, one for what it costs to reach people (CPM, CTR) and one for how
// often a click becomes the result (CVR). A single long query stuffed with every
// attribute returned generic pages, while short focused ones returned the benchmark
// reports themselves (live 2026-09-16).
function buildBenchmarkQueries({ product, intent }) {
  const year = resolveCurrentYear(intent?.current_iso_date);
  const industry = product?.industry || "";
  const physical = !product?.type || product.type === "physical_product";
  const leads = ["LEAD", "LEAD_GENERATION"].includes(intent?.planned_optimization_event);
  const event = intent?.planned_optimization_event;
  const traffic = event === "LANDING_PAGE_VIEWS";
  const result = leads ? "lead" : intent?.planned_optimization_event === "PURCHASE" ? "purchase" : traffic ? "landing page view" : "conversion";

  // Online-store price anchors only fit a physical product; a subscription searched with
  // them pulled store benchmarks.
  const aovOrPrice = Math.max(product?.aov_cents || 0, product?.price_cents || 0);
  const tier = !physical ? ""
    : aovOrPrice >= 100000 ? "luxury high-ticket"
      : aovOrPrice >= 20000 ? "high-ticket considered purchase"
        : aovOrPrice >= 2500 ? "ecommerce" : "";
  const retargeting = intent?.planned_audience_role === "retention" ? "retargeting" : "";

  const join = (...parts) => parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  // Awareness and engagement are priced from CPM and one rate of their own, not a click funnel.
  if (event === "REACH") {
    return { cost: join("Facebook Meta ads CPM benchmarks", year, industry), conversion: join("Facebook ads reach campaign frequency benchmark", industry, year) };
  }
  if (event === "POST_ENGAGEMENT") {
    return { cost: join("Facebook Meta ads CPM benchmarks", year, industry), conversion: join("Facebook ads cost per engagement benchmark", industry, year) };
  }
  return {
    cost: join("Facebook Meta ads benchmarks", year, industry, "CPM CTR cost per", result, retargeting),
    conversion: traffic
      ? join("Facebook ads landing page view rate per link click benchmark", industry, year)
      : join("Facebook ads", leads ? "lead generation" : "", result, "conversion rate benchmark", industry, !physical ? product?.type : tier, year),
  };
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
  if (!results.length) return "[FETCHED SOURCES]: none — the search returned no benchmark pages.";
  const lines = ["[FETCHED SOURCES — these are real URLs Tavily fetched, ground your ranges in these specific results]"];
  results.forEach((r, i) => {
    lines.push("");
    lines.push(`Source ${i + 1}: ${r.title}`);
    lines.push(`URL: ${r.url}`);
    lines.push(`Authority: ${r.authority_score >= 70 ? "high" : r.authority_score >= 50 ? "moderate (benchmark publisher with commercial interest)" : "low (may repeat another publisher's figures; prefer the original)"}`);
    if (r.published) lines.push(`Published: ${r.published}`);
    lines.push(`Snippet: ${r.snippet}`);
  });
  return lines.join("\n");
}

// ── Tavily search ───────────────────────────────────────────────────────
/** Benchmark publishers, searched first. Their own reports rather than pages repeating them. */
const PUBLISHER_DOMAINS = [
  "facebook.com", "meta.com", "searchengineland.com", "marketingdive.com", "adweek.com", "hubspot.com",
  "wordstream.com", "localiq.com", "triplewhale.com", "revealbot.com", "bir.ch", "databox.com",
  "unbounce.com", "varos.com", "lebesgue.io", "superads.ai", "adamigo.ai", "adespresso.com",
];

async function searchOnce(client, query, options) {
  const response = await client.search(query, { searchDepth: "advanced", includeAnswer: false, ...options });
  // Debited per call: each is a real Tavily charge.
  await recordWebSearchUsage({ searches: 1, depth: "advanced", via: "cpa_grounding" });
  return response?.results ?? [];
}

/**
 * Publishers first, the open web only when they return fewer than two pages. Nothing is
 * dropped for its domain: a hard allow-list left a live search with 0 of 8 relevant pages.
 * Authority is a label the synthesis weighs, and a number still has to trace to a fetched
 * page to count. Tavily gives general results no publish date, so freshness comes from the
 * year in the query and the year each source states, not a date filter that can't be checked.
 */
async function fetchBenchmarkSources({ query }) {
  try {
    const client = getTavilyClient();
    let raw = await searchOnce(client, query, { maxResults: 5, includeDomains: PUBLISHER_DOMAINS });
    if (raw.length < 2) raw = [...raw, ...(await searchOnce(client, query, { maxResults: 6 }))];
    const seen = new Set();
    return raw
      .filter((r) => r?.url && !seen.has(r.url) && seen.add(r.url))
      .map((r) => ({
        title: r.title || "",
        url: r.url,
        // The whole excerpt: figures sit past the first 600 characters as often as not.
        snippet: (r.content || "").slice(0, 2000),
        authority_score: scoreAuthority(r.url),
        relevance: r.score || 0,
        published: r.publishedDate || r.published_date || null,
      }))
      .sort((a, b) => b.authority_score - a.authority_score || b.relevance - a.relevance);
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
- CVR: the campaign's optimization event per link click. For a lead campaign that is a lead or signup per click, for a sales campaign a purchase per click, and for a traffic campaign (LANDING_PAGE_VIEWS) the landing page view rate: the share of link clicks whose page finishes loading, which runs far above any conversion rate because nobody has to buy or sign up. A purchase, lead or signup rate in this slot prices a visit as if it were a sale. A purchase rate is not a lead rate.
- FREQUENCY (awareness, optimization REACH): how many times each person reached sees the ads over a month, as a ratio such as 1.8.
- ENGAGEMENT (engagement, optimization POST_ENGAGEMENT): Meta's post engagement per impression, in percent, on a campaign optimized for it. Meta counts every reaction, comment, share, save, link click, photo view and 3-second video play as one, so it runs several times a CTR or an organic engagement rate. Published benchmarks usually quote a cost per engagement instead: derive the rate from it as CPM in dollars / (10 x cost per engagement in dollars). A figure near a CTR (1 to 2%) is a different metric.
- Report a metric only from a source that reports that metric itself. Never derive it from a different one (a CTR scaled up, a purchase rate reused as another rate): when nothing reports it, set it to null and say so. No number is better than a made-up one.
- Estimate only the metrics requested below. Set every other metric to null.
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
    `Synthesize { ${metricsForEvent(intent?.planned_optimization_event).map((m) => m.toUpperCase()).join(", ")} } ranges grounded in the fetched sources above. Cite the actual URLs you drew from. Decline cleanly if the fetched content doesn't support confident ranges for this segment.`,
  ].join("\n");
}

// ── Grounding check ─────────────────────────────────────────────────────
const sameUrl = (a, b) => String(a || "").trim().replace(/\/+$/, "").toLowerCase() === String(b || "").trim().replace(/\/+$/, "").toLowerCase();

/**
 * Each metric keeps only the sources whose url is a page that was fetched. A metric with none
 * left is dropped, and a cost per result needs every metric it is built from, so the estimate
 * declines rather than passing a remembered number off as a searched one. Pure.
 */
export function keepGroundedSources(estimate, fetchedUrls = [], metrics = ["cpm", "ctr", "cvr"]) {
  if (!estimate || estimate.declined) return estimate;
  const out = { ...estimate };
  const unbacked = [];
  const needed = metrics.map((m) => METRIC_FIELDS[m]);
  for (const key of needed) {
    const metric = out[key];
    if (!metric) continue;
    const grounded = (metric.sources || []).filter((s) => s?.url && fetchedUrls.some((u) => sameUrl(u, s.url)));
    if (grounded.length) out[key] = { ...metric, sources: grounded };
    else { out[key] = null; unbacked.push(key.split("_")[0].toUpperCase()); }
  }
  if (needed.some((key) => !out[key])) {
    const missing = unbacked.length ? unbacked.join(", ") : "a metric";
    return { ...out, declined: true, decline_reason: `The fetched pages didn't back ${missing}.` };
  }
  return out;
}

// ── Main entry point ────────────────────────────────────────────────────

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
      ...NULL_METRICS,
      reasoning: "", caveats: [],
    };
  }

  // 1. Build canonical bucket + check global cache
  const bucket = canonicalBucket({ product, intent, brand, pixel, metrics: metricsForEvent(intent?.planned_optimization_event) });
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

  // 2. Fetch sources: the cost query and the conversion query, merged. When the current
  //    year is thin (annual reports land Jan–Mar), retry both with the prior year.
  const currentYear = resolveCurrentYear(intent?.current_iso_date);
  const fetchAll = async (queries) => {
    const lists = await Promise.all([fetchBenchmarkSources({ query: queries.cost }), fetchBenchmarkSources({ query: queries.conversion })]);
    const seen = new Set();
    return lists.flat().filter((r) => !seen.has(r.url) && seen.add(r.url))
      .sort((a, b) => b.authority_score - a.authority_score || b.relevance - a.relevance)
      .slice(0, 8);
  };
  const queries = buildBenchmarkQueries({ product, intent });
  const searchStarted = Date.now();
  console.log("\n[cpa-debug:funnelEstimatorGrounded] search starting");
  console.dir({ queries, year: currentYear }, { depth: null, colors: true });
  let sources = await fetchAll(queries);
  if (sources.length < 2) {
    const prior = { cost: queries.cost.replace(String(currentYear), String(currentYear - 1)), conversion: queries.conversion.replace(String(currentYear), String(currentYear - 1)) };
    const seen = new Set(sources.map((x) => x.url));
    for (const x of await fetchAll(prior)) if (!seen.has(x.url)) { sources.push(x); seen.add(x.url); }
  }
  console.log(`[cpa-debug:funnelEstimatorGrounded] ${sources.length} pages to synthesize from (search ${Date.now() - searchStarted}ms)`);

  // Nothing fetched: decline rather than ask the model to synthesize from nothing.
  if (sources.length === 0) {
    const declined = {
      declined: true,
      decline_reason: "The search returned no benchmark pages for this segment.",
      ...NULL_METRICS,
      reasoning: `Searches "${queries.cost}" and "${queries.conversion}" returned no pages.`,
      caveats: ["Web grounding fallback exhausted — falling through to no_projection."],
      fetched_url_count: 0,
    };
    await writeCache("grounded", bucket, declined);
    return { ...declined, cache_key: cacheKey, source: "fresh" };
  }

  // 3. AI synthesis grounded in fetched sources
  console.log("[cpa-debug:funnelEstimatorGrounded] Invoking AI synthesis (Sonnet 5.5)");
  let aiOutput;
  try {
    const fetchedBlock = formatFetchedSources(sources);
    const synthStarted = Date.now();
    // ⚠️ SONNET 5.5, NATIVE (speed audit 2026-10-11): the same fetched pages in 10-11s instead of
    // 46-47s on Sonnet 4.6, the same sources kept, and ranges inside the spread 4.6 itself gives
    // run to run. This is the slowest step of the first research turn whenever the cache is cold.
    const { object } = await generateObjectWithFallback("analysis", {
      native: true,
      schema: FunnelEstimateResultSchema,
      system: SYSTEM_PROMPT,
      prompt: buildUserPrompt({ product, intent, brand, customer, pixel, fetchedSources: fetchedBlock }),
      maxOutputTokens: 8000,
    }, "claude-sonnet-5");
    console.log(`[perf] · benchmark synthesis ${Date.now() - synthStarted}ms`);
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
      ...NULL_METRICS,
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
  const metrics = metricsForEvent(intent?.planned_optimization_event);
  const validated = keepGroundedSources(applyValidationRules(aiOutput, { metrics, event: intent?.planned_optimization_event }), sources.map((s) => s.url), metrics);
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
  buildBenchmarkQueries,
  fetchBenchmarkSources,
  formatFetchedSources,
  scoreAuthority,
  buildUserPrompt,
};
