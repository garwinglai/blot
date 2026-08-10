/**
 * research_competitor_ads — read-only tool for CONVERSE mode.
 *
 * Pulls competitor ads from the Meta Ad Library and emits a research_results
 * payload that chatStreamUnified lifts into messageMetadata. The chat surface
 * renders an "Open Research panel" card; clicking it opens the Research panel
 * pre-loaded with these ads.
 *
 * Returns the whole page (capped at 50), in the provider's own order with
 * duplicates collapsed and brand runs broken up (see rankCompetitorAds). The Ad
 * Library exposes no spend, impressions, or CTR for commercial ads, so nothing
 * here ranks by performance. Be honest in user-facing prose: these are keyword
 * matches, never "top performing" or "best".
 *
 * Roughly a quarter of any page is off-topic — Meta matches the keyword against
 * page NAMES as well as ad copy, so a trash-bag brand can surface on "puppy
 * pads". The fix is a sharper keyword, not a cleverer sort; see adLibrary.js for
 * why the provider's relevance sort is a trap.
 *
 * Source: ScrapeCreators (services/scrapeCreators/adLibrary). The official Meta
 * ads_archive API only returns EU/political ads, so it cannot serve US
 * commercial competitor research — ScrapeCreators reads the public Ad Library
 * site, which has all commercial ads.
 */

import { tool } from "ai";
import { z } from "zod";
import { searchAdLibrary } from "@/services/scrapeCreators/adLibrary";
import { rankCompetitorAds } from "@/lib/ads/research/rankCompetitorAds";
import {
  collectPriorResearch,
  findPriorResearch,
  summarizePriorResearch,
} from "@/lib/ads/research/priorResearch";

// One ScrapeCreators call returns one page; show the whole page instead of
// slicing it down. The provider bills per request, not per ad, so a page we
// already paid for is free to display in full. 50 caps a runaway page.
const PAGE_CAP = 50;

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

export function createResearchCompetitorAdsTool(ctx = {}) {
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
      "The panel shows the full page of closest matches, and the user can filter " +
      "it to video or statics there without spending another search. DO NOT list " +
      "the ads inline — the panel is the surface for that.\n\n" +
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
      media_type: z.enum(["ALL", "IMAGE", "VIDEO", "MEME", "IMAGE_AND_MEME"]).default("ALL").describe(
        "Which creative formats to pull. ALL = statics and video together (use " +
        "this when the user says 'both' or doesn't care). VIDEO = video only. " +
        "IMAGE = statics only. MEME = Meta's meme-style statics. IMAGE_AND_MEME " +
        "= every static. ASK THE USER before searching when they haven't said — " +
        "see the COMPETITOR RESEARCH rules.",
      ),
      country: z.string().length(2).default("US").describe(
        "ISO 2-letter country code for ads reach. Default US. Use the user's market " +
        "when they specify one.",
      ),
    }),
    execute: async ({ search_terms, media_type, country }) => {
      try {
        console.info("[blot:diag] research_competitor_ads: invoked", {
          search_terms,
          media_type,
          country,
        });

        // Already pulled this exact search in this conversation? Serve it from
        // the thread. A tool result never survives into the next turn's history,
        // so Blot re-calls this mid-build with no idea it already has the
        // answer. Paying for the same page twice is the smaller half of the
        // cost: the second pull also stamps research_results onto a turn the
        // user never asked for research on, and the "View N competitor ads"
        // card renders again out of nowhere. Returning under `prior_research`
        // (not `research_results`) is what keeps the duplicate card off the
        // chat — chatStreamUnified only lifts a card for `research_results`.
        const prior = findPriorResearch(
          ctx.priorResearch || collectPriorResearch(ctx.history),
          { search_term: search_terms, media_type, country },
        );
        if (prior && prior.ads.length > 0) {
          console.info("[blot:diag] research_competitor_ads: served from this chat's earlier pull, no API call", {
            search_terms,
            media_type,
            country,
            ad_count: prior.ads.length,
          });
          return JSON.stringify({
            prior_research: {
              ...summarizePriorResearch(prior),
              note:
                "You already ran this exact search earlier in this conversation, so nothing was searched again "
                + "and no new research card was added. These ads are still loaded in the Research panel — the "
                + "user opens it from the sidebar whenever they want. Answer from the list above. Do not tell "
                + "the user you just searched, and do not point at a new card below your reply: there isn't "
                + "one. Only search again for a genuinely different keyword, market, or format.",
            },
          });
        }

        const { ads, cursor } = await searchAdLibrary({
          query: search_terms,
          country: country.toUpperCase(),
          limit: PAGE_CAP,
          mediaType: media_type,
        });

        if (!Array.isArray(ads) || ads.length === 0) {
          return JSON.stringify({
            research_results: {
              search_term: search_terms,
              country,
              media_type,
              ads: [],
              fetched_at: new Date().toISOString(),
              empty_reason: "no_active_ads",
            },
          });
        }

        // Relevance order, duplicates collapsed, brand runs broken up. Show the
        // whole page — the call is already paid for, so slicing it down just
        // discards value the user already bought.
        const ranked = rankCompetitorAds(ads, PAGE_CAP);

        return JSON.stringify({
          research_results: {
            search_term: search_terms,
            country,
            // The panel needs the media type this page was pulled under, so a
            // later "load more" pages the SAME result set (the cursor belongs to
            // the whole param set, not just the keyword).
            media_type,
            ads: ranked,
            // Cursor for the pool's next page — powers "Find more" in the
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
