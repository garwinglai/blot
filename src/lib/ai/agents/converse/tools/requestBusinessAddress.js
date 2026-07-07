import { tool } from "ai";
import { z } from "zod";

/**
 * Ask the user for their business address — the ONE thing Blot asks for when it
 * decides a campaign should run on a local radius. Renders an inline card with
 * the Google Places widget (BusinessAddressChoice); the user confirms/edits, and
 * the geocoded address rides back to Blot on the conversation as campaign-scoped
 * geo (never through this tool's JSON). Blot then recommends the radius.
 *
 * The tool itself only SIGNALS the ask — it emits a prompt_for_choice envelope.
 * The card reads the user's saved address client-side (useBrandKit) and opens in
 * "confirm this address" or "enter one" mode accordingly, so the tool doesn't
 * need (and can't reliably see) the address here.
 *
 * Only call this for a LOCAL business. If an address is already on file the card
 * lets the user confirm it in one tap; otherwise they enter one.
 */
export function createRequestBusinessAddressTool() {
  return tool({
    description:
      "Ask the user to enter or confirm their business address, used to target ads on a local radius. " +
      "Renders an inline card with address autocomplete. Call this ONLY when you've decided this campaign " +
      "should run locally and there's no usable address on file (or the user wants to change it). " +
      "Do NOT try to take an address as plain text — always use this card.",
    inputSchema: z.object({
      reason: z
        .string()
        .optional()
        .describe(
          "One short, plain sentence telling the user why you need the address, in your own voice " +
          "(e.g. 'Since you serve customers in person, I'll target ads around your location — what's the address?'). " +
          "Shown above the address field.",
        ),
    }),
    execute: async ({ reason }) => {
      return JSON.stringify({
        prompt_for_choice: "business_address",
        reason: reason || "I'll use this to target your ads around your location.",
      });
    },
  });
}
