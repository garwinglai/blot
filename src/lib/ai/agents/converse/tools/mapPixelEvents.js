import { tool } from "ai";
import { z } from "zod";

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
 */
export function createMapPixelEventsTool() {
  return tool({
    description:
      "Show the pixel-event mapping card, which asks the user what each of their pixel's custom events " +
      "means. Call this when their pixel fires events that are not Meta's standard names and you need to " +
      "know what they measure before planning — budget, forecasts and the conversion event all depend on " +
      "it. Do NOT guess what an event means from its name, and do NOT state a mapping yourself: an event " +
      "called 'Lead | ...' is frequently a button click, not a lead. Ask once; the answer is saved to the " +
      "pixel and reused for every future campaign. The card explains itself, so do not restate what it is in your " +
      "own message — introduce it in one line at most and let the user work through it.",
    /**
     * ⚠️ NO `reason` PARAM, DELIBERATELY. Blot used to write this line, and on a
     * live turn it produced three clauses about the daily budget floor and the
     * projected cost per subscriber — accurate, and unreadable to the person it
     * was for. The sentence has one job on every single turn, so per-turn
     * judgment buys nothing here and only risks that. The card owns its copy.
     */
    inputSchema: z.object({}),
    execute: async () => JSON.stringify({ prompt_for_choice: "pixel_event_map" }),
  });
}
