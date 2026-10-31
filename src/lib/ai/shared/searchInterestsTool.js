/**
 * meta_setup with action interests tool — resolve plain interest terms to real Meta interest
 * refs {id, name} with audience size, so Blot can pick targeting DURING the chat
 * and carry the chosen interests into a plan-update (add_ad_set) proposal.
 *
 * Meta's interest ids are opaque, so Blot can't invent them. It names terms
 * ("Dog owners", "Petco"), this tool looks each up against the live taxonomy,
 * and returns options with audience size. Blot then includes the {id, name} it
 * wants in the add_ad_set bundle's `interests` — the set launches with them set
 * instead of staying broad. Read-only; nothing is committed here.
 */

import { tool } from "ai";
import { z } from "zod";
import { searchAdInterests } from "@/services/meta/targeting/searchInterests";

export function createSearchInterestsTool(context) {
  const { metaAccessToken } = context || {};

  return tool({
    description:
      "Look up Meta detailed-targeting interests by name and get their real id + " +
      "audience size. Use this while discussing WHO a new ad set should target. " +
      "BEFORE you search, GROUND your terms in what the product ACTUALLY is and who " +
      "buys it — not the product's name. A 'Leo Bed' that is a dog bed is pet " +
      "furniture; its buyers are dog owners and pet shoppers, so search 'Dog owners', " +
      "'Pet supplies', 'Dog Lovers' — NOT 'Interior design' or 'Modern furniture'. If " +
      "you're not certain what the product is or its category, consult the product " +
      "catalog / brand context FIRST, then search. Pass the plain terms you'd type in " +
      "Ads Manager; the tool returns the closest matches for each with audience size. " +
      "Recommend the 1-2 you'd run and why, then put the chosen {id, name} in the " +
      "add_ad_set change's `interests` array so the set launches with real targeting.",
    inputSchema: z.object({
      terms: z
        .array(z.string())
        .min(1)
        .max(6)
        .describe(
          "Plain-language interest terms to look up (e.g. [\"Dog owners\", \"Pet supplies\", \"Petco\"]). " +
            "1-6 terms per call."
        ),
    }),
    execute: async ({ terms }) => {
      if (!metaAccessToken) {
        return {
          error: "not_connected",
          message: "No Meta connection is available, so interests can't be looked up. The ad set can still launch broad.",
        };
      }
      const unique = [...new Set((terms || []).map((t) => (t || "").trim()).filter(Boolean))].slice(0, 6);
      console.info(`[chat:flow] meta_setup with action interests terms=${JSON.stringify(unique)}`);
      const results = [];
      for (const term of unique) {
        try {
          const matches = await searchAdInterests(metaAccessToken, term, { limit: 6 });
          results.push({
            term,
            matches: matches.map((m) => ({ id: m.id, name: m.name, reach: m.reach, path: m.path })),
          });
        } catch (err) {
          // Fail-open per term so one bad lookup never blocks the others.
          console.warn(`[chat:flow] meta_setup with action interests term="${term}" FAILED:`, err?.message);
          results.push({ term, matches: [] });
        }
      }
      console.info(
        `[chat:flow] meta_setup with action interests results=`
        + JSON.stringify(results.map((r) => ({ term: r.term, top: r.matches[0]?.name || "none", n: r.matches.length }))),
      );
      return { results };
    },
  });
}
