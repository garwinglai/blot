/**
 * research_competitor_ads — read-only tool for CONVERSE mode.
 *
 * Pulls competitor ads from the Meta Ad Library and emits a research_results
 * payload that chatStreamUnified lifts into messageMetadata. The chat surface
 * renders an "Open Research panel" card; clicking it opens the Research panel
 * pre-loaded with these ads.
 *
 * "Top N" is defined as longest-running: sort by ad_delivery_start_time
 * ascending. The Ad Library does NOT expose spend, impressions, or CTR for
 * commercial ads, so "longest running" is the most reliable proxy for what
 * is working. Be honest in user-facing prose: "longest-running" not "top
 * performing".
 *
 * Source: ScrapeCreators (services/scrapeCreators/adLibrary). The official Meta
 * ads_archive API only returns EU/political ads, so it cannot serve US
 * commercial competitor research — ScrapeCreators reads the public Ad Library
 * site, which has all commercial ads.
 */

import { tool } from "ai";
import { z } from "zod";
import { searchAdLibrary } from "@/services/scrapeCreators/adLibrary";

/**
 * Map an upstream failure to a clean, user-facing message. Never leaks the
 * provider name, endpoint path, or raw HTTP status — those stay in the log.
 * The message is written so the LLM can relay it verbatim.
 */
function userFacingResearchError(status) {
  if (status === 402 || status === 403) {
    return "Competitor ad research is temporarily unavailable. This is on our end, not your search. Please try again later.";
  }
  if (status === 429) {
    return "Competitor ad research is busy right now. Give it a minute and try again.";
  }
  if (typeof status === "number" && status >= 500) {
    return "The ad research service is having a hiccup. Please try again in a bit.";
  }
  return "Couldn't pull competitor ads right now. Please try again, or try a different keyword.";
}

export function createResearchCompetitorAdsTool() {
  return tool({
    description:
      "Search the Meta Ad Library for competitor ADS matching a keyword and " +
      "surface the longest-running matches in the Research panel. Use when the " +
      "user wants to study competitor ads — they say 'ads', 'Facebook ads', " +
      "'Meta ads', 'what they're running', 'competitors', or ask to study " +
      "competitor copy/angles.\n\n" +
      "CRITICAL — pick a FOCUSED 1-3 word keyword competitors would actually " +
      "use in headlines. Translate the user's intent into the keyword:\n" +
      "  • 'show me what meal kit companies are running' → 'meal kit'\n" +
      "  • 'research productivity SaaS ads' → 'productivity app'\n" +
      "  • 'what are skincare brands doing' → 'skincare'\n" +
      "AVOID long phrases ('subscription food delivery for busy professionals') " +
      "— the Ad Library returns 0 hits on narrow matches. When in doubt, broader " +
      "is better.\n\n" +
      "Brand-name searches ('show me Athletic Greens ads') currently work only " +
      "by trying the brand name as keyword — there is no reliable brand→page-id " +
      "lookup yet. Pass the brand name as search_terms and tell the user some " +
      "matches may be from other brands using that term.\n\n" +
      "After this tool returns successfully WITH ads (ads array length > 0): " +
      "briefly summarize what you found (1-2 sentences: niche + the angles you " +
      "notice) and direct the user to the View Research card below your reply. " +
      "DO NOT list the ads inline — the panel is the surface for that.\n\n" +
      "WHEN ads ARRAY IS EMPTY (length === 0): the search returned nothing. " +
      "DO NOT invent a competitive landscape, brand names, or market analysis " +
      "from your training data — your job is research, not fabrication. DO NOT " +
      "say 'temporary index gap' or speculate about why it's empty. DO NOT " +
      "reference the View Research card — it does not render when ads are " +
      "empty. INSTEAD: say briefly that you couldn't find ads on that exact " +
      "term, and suggest 1-2 alternate keywords the user could try (a broader " +
      "or differently-worded version of their query). Keep it to 2 sentences.",
    inputSchema: z.object({
      search_terms: z.string().min(2).max(60).describe(
        "1-3 focused keywords competitors would use in their ad copy. Examples: " +
        "'meal kit', 'protein powder', 'skincare', 'crm software'. NOT long sentences.",
      ),
      country: z.string().length(2).default("US").describe(
        "ISO 2-letter country code for ads reach. Default US. Use the user's market " +
        "when they specify one.",
      ),
      limit: z.number().int().min(1).max(25).default(10).describe(
        "How many ads to return. Default 10. Increase only if the user explicitly " +
        "asks for more.",
      ),
    }),
    execute: async ({ search_terms, country, limit }) => {
      try {
        console.info("[blot:diag] research_competitor_ads: invoked", {
          search_terms,
          country,
          limit,
        });

        // Pull a wider pool (3× limit, capped) so the longevity sort is
        // meaningful — taking top-10 by start date from a 30-ad pool gives
        // a stronger "what survived" signal than from 10.
        const pool = Math.min(50, Math.max(limit * 3, limit));
        const { ads, cursor } = await searchAdLibrary({
          query: search_terms,
          country: country.toUpperCase(),
          limit: pool,
        });

        if (!Array.isArray(ads) || ads.length === 0) {
          return JSON.stringify({
            research_results: {
              search_term: search_terms,
              country,
              ads: [],
              fetched_at: new Date().toISOString(),
              empty_reason: "no_active_ads",
            },
          });
        }

        // Sort by start time ascending — oldest first = longest-running =
        // surviving Meta's auction = profitable enough to keep alive.
        const sorted = [...ads].sort((a, b) => {
          const at = a.ad_delivery_start_time ? new Date(a.ad_delivery_start_time).getTime() : Infinity;
          const bt = b.ad_delivery_start_time ? new Date(b.ad_delivery_start_time).getTime() : Infinity;
          return at - bt;
        });

        const top = sorted.slice(0, limit);

        return JSON.stringify({
          research_results: {
            search_term: search_terms,
            country,
            ads: top,
            // Cursor for the pool's next page — powers "Find 10 more" in the
            // Research panel without re-showing these ads.
            cursor: cursor || null,
            fetched_at: new Date().toISOString(),
          },
        });
      } catch (err) {
        // Keep the real detail (path + HTTP status) in the server log only —
        // never surface the upstream provider, endpoint, or status code to the
        // user. Map to a clean message the LLM can relay as-is.
        console.error("[research_competitor_ads] failed:", err?.message, {
          status: err?.status,
        });
        return JSON.stringify({
          error: userFacingResearchError(err?.status),
        });
      }
    },
  });
}
