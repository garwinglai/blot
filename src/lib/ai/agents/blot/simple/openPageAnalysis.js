/**
 * open_page_analysis — hand the owner the door to the Landing Page panel instead of reading the
 * page in chat.
 *
 * ⚠️ THIS REPLACED A TOOL THAT DID THE WORK HERE (analyze_landing_page), AND THE REPLACEMENT IS THE
 * POINT. A full read is fourteen screenshots, a speed measurement and a vision call, and in chat all
 * of that arrives as a paragraph. The panel is the surface built for it: a progress list while it
 * runs, a Cancel button that really stops the spending, the page rendered beside its findings, phone
 * and desktop tabs, and every finding clickable to the part of the page it is about. Answering
 * "analyze my landing page" with prose spends the expensive half and throws away the half that
 * makes it useful.
 *
 * So chat's job here is to get them to the panel with the address already filled in, and then to be
 * the place they ask about what it found — which is what the panel's chat scope is for
 * (assembleLandingContext puts the open report in the prompt, so "what should I fix first" answers
 * from the read on screen rather than paying to look again).
 *
 * ⚠️ ONE DOOR, DELIBERATELY. Two ways to start a page read means the model picks, and picking is
 * exactly what it has proved unreliable at on this feature. The campaign build still runs a read
 * server-side without asking — that is not the owner starting an analysis, it is a check inside
 * something else they did ask for.
 *
 * Costs nothing to call: no fetch, no model, no scrape. It is a signpost.
 */

import { tool } from "ai";
import { z } from "zod";
import { isWebUrl, normalizeWebUrl } from "@/lib/utils/webUrl";
import { getPlanLandingUrl, resolveBusinessHomepage } from "@/lib/ads/plan/planAccessors";

export function createOpenPageAnalysisTool(ctx = {}) {
  return tool({
    description:
      "Open the Landing Page analyzer for the owner, with the address filled in. Call this whenever they ask you to analyze, audit, review, or check a landing page they are sending ads to — do NOT read the page yourself for that. "
      + "It puts a button in the chat that opens the analyzer, where they press Analyze and get the page rendered beside every finding, on phone and desktop, with load speed and the page checked against their product record. "
      + "Once it has run they can ask you about it right here and you will be looking at the same report. "
      + "For a page you only need to glance at to answer a question in your reply, use inspect_website instead.",
    inputSchema: z.object({
      url: z
        .string()
        .optional()
        .describe("The page to analyze, if the owner named one. Omit to use the page this campaign points at, or their website."),
    }),
    execute: async ({ url }) => {
      /**
       * ⚠️ THE FALLBACK CHAIN IS THE SAME ONE THE CAMPAIGN BUILD USES. The owner saying "analyze my
       * landing page" with no address means the page their ads point at, and failing that their
       * site — resolved from the record rather than asked for, because they have already told us
       * both. `resolveBusinessHomepage` reads the brand kit's key correctly; the expression it
       * replaced was null on every plan ever built.
       */
      const raw = url
        || getPlanLandingUrl(ctx.plan?.plan_data)
        || resolveBusinessHomepage(ctx.businessProfile, ctx.brandKit)
        || null;

      const target = raw ? normalizeWebUrl(raw) : null;
      // No address anywhere. Say so plainly rather than opening an empty form and leaving the
      // owner to work out what it wants.
      if (!target || !isWebUrl(target)) {
        return {
          ok: false,
          reason: "You don't have an address for the page. Ask the owner for the link to the page their ads send people to, then call this again with it.",
        };
      }

      return {
        ok: true,
        // ⚠️ THE KEY THE CHAT RUNTIME WATCHES FOR — it becomes the button under the reply.
        page_analysis_offer: { url: target },
        note:
          `A button to open the analyzer on ${target} is now under your reply. Tell them to press it, run the analysis on that page, `
          + "and then come back here and ask you anything about what it found — you will be reading the same report they are. "
          + "Do not describe the page yourself: you have not looked at it, and the analysis is about to.",
      };
    },
  });
}
