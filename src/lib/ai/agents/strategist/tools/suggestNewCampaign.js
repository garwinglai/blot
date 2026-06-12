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
      "Suggest starting a fresh chat for a new campaign. Call this when a plan " +
      "already exists in THIS conversation AND the user signals they want to " +
      "start a new/separate campaign — e.g. they introduce a different product " +
      "(different URL, name, or category) than the current plan is for, or they " +
      "say things like 'let's start a new campaign' or 'I want to advertise " +
      "something else'. Keeping each campaign in its own chat keeps the strategy, " +
      "context, and quality of work clean. This surfaces an inline 'Start new " +
      "campaign' button — do NOT also clear or overwrite the current plan.",
    inputSchema: z.object({
      detected_product: z
        .string()
        .optional()
        .describe("The new product name or URL, if the user named one"),
      reason: z
        .string()
        .optional()
        .describe("Why this should be a separate campaign"),
    }),
    execute: async ({ detected_product = "", reason = "" }) => {
      return JSON.stringify({ suggest_new_chat: true, detected_product, reason });
    },
  });
}
