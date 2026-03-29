/**
 * suggest_new_campaign tool — signals that a second distinct product was detected
 * mid-conversation. Returns a suggest_new_chat flag for the frontend to render
 * an inline "Start new campaign" button.
 */

import { tool } from "ai";
import { z } from "zod";

export function createSuggestNewCampaignTool() {
  return tool({
    description:
      "Signal that a second distinct product was detected mid-conversation. " +
      "Call when the user introduces a different product (different URL, name, or category) " +
      "from the one the current campaign plan is for. Surfaces a suggestion to start a fresh campaign.",
    inputSchema: z.object({
      detected_product: z.string().describe("The new product name or URL detected"),
      reason: z.string().describe("Why this should be a separate campaign"),
    }),
    execute: async ({ detected_product, reason }) => {
      return JSON.stringify({ suggest_new_chat: true, detected_product, reason });
    },
  });
}
