/**
 * confirm_campaign_intent tool — surfaces the "Yes, let's plan" / "Never mind" card.
 * Call this IMMEDIATELY when the user expresses intent to create, run, launch, or plan a campaign.
 * Do NOT ask discovery questions first — the card shows a dynamic acknowledgment of what the
 * user said plus the two-step plan, and the structured intake handles the rest.
 */

import { tool } from "ai";
import { z } from "zod";

export function createConfirmCampaignIntentTool() {
  return tool({
    description:
      "Call IMMEDIATELY when the user wants to create, run, launch, or plan a campaign. " +
      "Do NOT ask discovery questions before calling this. Your text response alongside the call " +
      "must be a 1-2 sentence acknowledgment referencing anything specific they mentioned " +
      "(product, promotion, goal) — NOT questions. The card below your message shows the " +
      "2-step plan and the Yes/Never mind buttons.",
    inputSchema: z.object({
      productMention: z.string().nullable().describe("Product, service, or thing the user wants to advertise if they mentioned one (e.g. 'your Blue Hoodie', 'your new launch'). null if not mentioned."),
      campaignContext: z.string().nullable().describe("Why they want to run ads if stated (e.g. 'Valentine's Day sale', 'new product launch', 'testing demand'). null if not mentioned."),
      offer: z.string().nullable().describe("Any specific promotion/discount mentioned (e.g. '20% off'), or null."),
      hasDeadline: z.boolean().nullable().describe("Whether the campaign is time-sensitive, or null if unknown."),
      deadline: z.string().nullable().describe("ISO date string if there's a hard deadline, or null."),
      summary: z.string().describe("INTERNAL ONLY — this is NOT shown to the user and is NOT your chat message. One concise factual sentence capturing what they want to advertise and why, fed to downstream systems as context. Use only what they said — don't invent details. Your user-facing acknowledgment lives in your separate text response, written in 2nd person."),
    }),
    execute: async (args) => {
      return JSON.stringify({
        prompt_for_choice: "confirm_start_intake",
        discovery: {
          productMention: args.productMention,
          campaignContext: args.campaignContext,
          offer: args.offer,
          hasDeadline: args.hasDeadline,
          deadline: args.deadline,
          summary: args.summary,
        },
      });
    },
  });
}
