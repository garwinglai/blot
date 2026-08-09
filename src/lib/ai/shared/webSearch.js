/**
 * Web search via Tavily — pre-fetches results for injection into system prompt.
 * Works with all models. No tool/maxSteps dependency.
 *
 * Strategist agent (Path B) calls webSearchTool directly with recency,
 * authority, and bias guardrails. fetchWebSearchResults pre-fetches results for
 * prompt injection (Path A).
 */

import { tool } from "ai";
import { z } from "zod";
import { getTavilyClient } from "@/services/tavily";
import { recordWebSearchUsage } from "@/lib/billing/credits";

// ── Authority scoring ──────────────────────────────────────────────────
// Used to rank search results by source quality. Meta's own docs > neutral
// industry analyses > vendor/agency blogs (which carry commercial bias).

const META_OFFICIAL_DOMAINS = [
  "facebook.com/business",
  "developers.facebook.com",
  "transparency.facebook.com",
  "meta.com/business",
  "about.fb.com",
];
const INDUSTRY_PUB_DOMAINS = [
  "searchengineland.com", "marketingland.com", "marketingdive.com",
  "adweek.com", "adage.com", "techcrunch.com", "wsj.com", "nytimes.com",
  "thinkwithgoogle.com", "shopify.com/blog", "hubspot.com",
];
// Vendors / agencies — useful but with commercial bias toward complexity or
// tool-driven workflows. Surface the bias before citing.
const COMMERCIAL_INTEREST_DOMAINS = [
  "adespresso.com", "triplewhale.com", "northbeam.io", "rockerbox.com",
  "klaviyo.com", "common-thread.com", "shogun.com", "smartly.io",
  "hootsuite.com", "sproutsocial.com", "hubspot.com/blog",
  "hawkemedia.com", "tinuiti.com", "agency", "consult",
];

function scoreAuthority(url = "") {
  const u = url.toLowerCase();
  if (META_OFFICIAL_DOMAINS.some((d) => u.includes(d))) return { score: 100, tier: "meta_official" };
  if (INDUSTRY_PUB_DOMAINS.some((d) => u.includes(d))) return { score: 70, tier: "industry_pub" };
  if (COMMERCIAL_INTEREST_DOMAINS.some((d) => u.includes(d))) return { score: 50, tier: "commercial_interest" };
  return { score: 30, tier: "general" };
}

function detectCommercialBias(url = "", title = "") {
  const u = url.toLowerCase();
  if (COMMERCIAL_INTEREST_DOMAINS.some((d) => u.includes(d))) {
    return "Source has commercial interest — vendor or agency selling related services.";
  }
  if (/agency|consultant|saas|platform|software/.test(u + " " + title.toLowerCase())) {
    return "Possible commercial bias — surface to user before citing as fact.";
  }
  return null;
}

/**
 * Build a search query enriched with business context.
 * Turns "who are my biggest competitors?" into
 * "NomoHaus competitors modern pet furniture 2026".
 */
function buildSearchQuery(userMessage, businessContext) {
  const name = businessContext?.businessName;
  const niche = businessContext?.nicheCategory;
  if (!name && !niche) return userMessage;

  const parts = [userMessage];
  if (name) parts.push(name);
  if (niche && niche !== "general") parts.push(niche);
  return parts.join(" ");
}

/**
 * Search the web and return formatted results for prompt injection.
 * @param {string} userMessage - Raw user message
 * @param {{ businessName?: string, nicheCategory?: string }} [businessContext]
 * @returns {Promise<string>} Formatted search results block for system prompt
 */
export async function fetchWebSearchResults(userMessage, businessContext) {
  try {
    const query = buildSearchQuery(userMessage, businessContext);
    const client = getTavilyClient();
    const response = await client.search(query, {
      maxResults: 5,
      searchDepth: "advanced",
      includeAnswer: true,
    });

    // One search issued, one search billed. Debited BEFORE the empty-result
    // return below: Tavily charges for the call, so a search that came back with
    // nothing is the one case where skipping the debit would be free money out
    // the door. Awaited so it can't be lost to a frozen serverless instance.
    // Cannot throw. The chat route already opened the meter scope this reads.
    await recordWebSearchUsage({ searches: 1, depth: "advanced", via: "chat_prefetch" });

    const results = response?.results ?? [];
    if (!results.length && !response?.answer) return "";

    const formatted = results
      .slice(0, 5)
      .map((r, i) => {
        const title = r.title || "Untitled";
        const url = r.url || "";
        const snippet = r.content?.slice(0, 400) || "";
        return `[${i + 1}] ${title}\n    URL: ${url}\n    ${snippet}`;
      })
      .join("\n\n");

    let block = `\n\nWEB SEARCH RESULTS for "${query}":\n${formatted}`;
    if (response.answer) {
      block += `\n\nSUMMARY: ${response.answer}`;
    }
    block += `\n\nINSTRUCTIONS: Synthesize these search results into a helpful response. Cite sources inline using [Source Name](url) format. If results are sparse, say what you found and note gaps.`;
    return block;
  } catch (err) {
    console.error("[webSearch] Tavily error:", err.message);
    return "";
  }
}

// ── AI-callable tool with guardrails ───────────────────────────────────

/**
 * Strategist-grade web search. Returns up to N results, each annotated with
 * authority tier and commercial-bias note. The agent is instructed via the
 * system prompt to prefer high-authority sources and to surface bias when
 * citing. Recency defaults to last 180 days (6 months) — override only when
 * the agent specifically needs older context.
 */
export const webSearchTool = tool({
  description:
    "Search the live web for current Meta best practices, recent algorithm " +
    "changes, competitor strategies, or industry news. Defaults to last 6 " +
    "months. Each result is scored by authority (meta_official > industry_pub " +
    "> commercial_interest > general) and flagged for commercial bias when " +
    "the source has a vendor/agency interest. Cite Meta's own docs whenever " +
    "available; surface bias before citing commercial sources.",
  inputSchema: z.object({
    query: z.string().min(3).max(300),
    recency_months: z.number().int().min(1).max(60).default(6)
      .describe("How recent results must be. Default 6 months. Bump only when older context is genuinely needed."),
    prefer_official: z.boolean().default(true)
      .describe("When true, ranks Meta-official sources first."),
    max_results: z.number().int().min(1).max(10).default(5),
  }),
  execute: async ({ query, recency_months, prefer_official, max_results }) => {
    try {
      const client = getTavilyClient();
      const days = Math.min(recency_months * 30, 1825);
      const response = await client.search(query, {
        maxResults: max_results,
        searchDepth: "advanced",
        includeAnswer: true,
        days,
      });

      // Billed per call, not per result — max_results changes what Tavily returns,
      // not what it charges. Debited before the empty-result return for the same
      // reason as the prefetch path above. Runs inside runBlot's meter scope.
      await recordWebSearchUsage({ searches: 1, depth: "advanced", via: "chat_tool" });

      const raw = response?.results ?? [];
      if (!raw.length && !response?.answer) {
        return JSON.stringify({ ok: true, results: [], answer: null, query });
      }

      const annotated = raw.map((r) => {
        const auth = scoreAuthority(r.url || "");
        const bias = detectCommercialBias(r.url || "", r.title || "");
        return {
          title: r.title || null,
          url: r.url || null,
          snippet: r.content?.slice(0, 500) || "",
          authority_score: auth.score,
          authority_tier: auth.tier,
          commercial_bias_note: bias,
        };
      });

      annotated.sort((a, b) => {
        if (prefer_official) return b.authority_score - a.authority_score;
        return 0;
      });

      return JSON.stringify({
        ok: true,
        query,
        recency_months,
        results: annotated,
        answer: response?.answer || null,
        guidance: "Prefer authority_tier=meta_official sources. When citing commercial_interest sources, surface the bias to the user before stating as fact.",
      });
    } catch (err) {
      return JSON.stringify({ ok: false, error: err.message });
    }
  },
});
