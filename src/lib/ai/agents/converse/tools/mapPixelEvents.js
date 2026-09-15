import { tool } from "ai";
import { z } from "zod";
import { resolvePixelMappingNeed, CONNECT_META_LINK } from "@/lib/ads/pixel/pixelMappingNeed";

/**
 * Ask the owner what their pixel's events actually mean, as an inline card.
 *
 * ⚠️ BLOT MUST NOT ANSWER THIS ITSELF, AND MUST NOT PRE-FILL A GUESS.
 *
 * The names lie. A live pixel fires "Lead | Try Free" 30 times and not one of
 * them is a lead — it fires when someone CLICKS to start, and the account only
 * exists after OAuth finishes. Reading that as 30 signups is what produced a
 * campaign reporting 14 leads against zero rows in the database.
 *
 * So this tool carries no proposed mapping. A suggested answer is the answer,
 * because people accept a confident one, and here a wrong accepted answer is
 * indistinguishable from a correct one until the money is spent. The owner is
 * the only one who knows what their own buttons do.
 *
 * The card loads the pixel's events itself (GET /api/integrations/meta/pixel-event-map)
 * so names and counts never ride through tool JSON.
 *
 * ⚠️ THE CARD IS THE EXCEPTION, NOT THE RETURN VALUE. This used to hand back
 * `prompt_for_choice` unconditionally, on the theory that a card which renders
 * nothing costs a correctly-set-up user nothing. It costs them the PARAGRAPH,
 * which the model writes and the card cannot suppress. Live 2026-08-26, an owner
 * with no Meta account at all was told four times to "go through the pixel
 * mapping card above" — pointing at a card that had returned null every time.
 * Now the three states are answered here and only one of them shows a card.
 */
export function createMapPixelEventsTool(ctx = {}) {
  return tool({
    description:
      "Find out whether this account has a pixel question worth asking, and show the mapping card if it does. " +
      "Call this ONCE, as soon as you know the campaign is Sales or Leads and before you talk budget or forecasts. " +
      "It answers one of three ways and you do what the answer says, nothing more: meta_not_connected (offer the " +
      "connect link once, then carry on asking the user for what you need), nothing_to_map (say NOTHING about " +
      "pixels and move on — there is no card on screen), or needs_mapping (a card is now on screen; introduce it " +
      "in one line at most and let the user work through it). Do NOT guess what an event means from its name, and " +
      "do NOT state a mapping yourself: an event called 'Lead | ...' is frequently a button click, not a lead. The " +
      "answer is saved to the pixel and reused for every future campaign.",
    /**
     * ⚠️ NO `reason` PARAM, DELIBERATELY. Blot used to write this line, and on a
     * live turn it produced three clauses about the daily budget floor and the
     * projected cost per subscriber — accurate, and unreadable to the person it
     * was for. The sentence has one job on every single turn, so per-turn
     * judgment buys nothing here and only risks that. The card owns its copy.
     */
    inputSchema: z.object({}),
    execute: async () => {
      let need;
      try {
        need = await resolvePixelMappingNeed({
          supabase: ctx.supabase,
          userId: ctx.userId,
          accessToken: ctx.metaAccessToken,
          // The account this chat resolved, so the question is about its pixel.
          adAccountId: ctx.adAccountId || null,
        });
      } catch {
        // Never let a pixel lookup take the turn down, and never guess a card
        // into existence off a failed read.
        need = { state: "nothing_to_map" };
      }

      if (need.state === "meta_not_connected") {
        return JSON.stringify({
          meta_not_connected: true,
          connect_link: CONNECT_META_LINK,
          guidance:
            "No Meta account is connected, so there is no pixel and NO CARD IS ON SCREEN. Never mention a pixel "
            + "card. Offer the connection ONCE, in one short line, as a link the user can click: "
            + `[Connect Meta](${CONNECT_META_LINK}). Say what it buys them — if they have run ads before you can `
            + "read that history and plan off their real cost per result instead of industry averages, and it is "
            + "also what the campaign launches through. Then keep going: this is a suggestion, not a gate. Ask "
            + "them for what you need directly and plan on their stated numbers. Do not raise it again.",
        });
      }

      if (need.state === "nothing_to_map") {
        return JSON.stringify({
          nothing_to_map: true,
          guidance:
            "Nothing to ask. Their pixel's events are already self-evident, already answered, or the owner "
            + "already declined. NO CARD IS ON SCREEN. Say nothing about pixels or mapping and carry on with the "
            + "campaign — a sentence about a card the user cannot see is worse than silence.",
        });
      }

      // The one state that renders. chatStreamUnified emits the card off
      // `prompt_for_choice`, so this key appears here and nowhere else.
      return JSON.stringify({
        prompt_for_choice: "pixel_event_map",
        pending_events: need.pending,
        guidance:
          "The card is now on screen, showing the events only the owner can explain. Introduce it in ONE line at "
          + "most and let them work through it — the card explains itself. If they skip it, that is their call: "
          + "say once that budget and forecasts fall back to industry averages, and carry on.",
      });
    },
  });
}
