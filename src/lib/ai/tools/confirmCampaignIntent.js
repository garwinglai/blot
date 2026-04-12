/**
 * confirm_campaign_intent tool — surfaces Yes/No buttons to start the intake wizard.
 * AI calls this after discovery chat when it understands WHY the user wants to run ads.
 */

import { tool } from "ai";
import { z } from "zod";

export function createConfirmCampaignIntentTool() {
  return tool({
    description:
      "Call ONLY when you fully understand WHY the user wants to run ads and need NO more information. " +
      "NEVER call this tool in the same response where you ask questions — if you still have questions, " +
      "just ask them and do NOT call this tool. When you call this tool, your text message must be a " +
      "confident summary of their goals, NOT questions. The UI shows Yes/No buttons below your message.",
    inputSchema: z.object({
      campaignContext: z.string().describe("Why the user wants to run ads (e.g. 'Valentine's Day sale', 'new product launch', 'testing value prop')"),
      offer: z.string().nullable().describe("Any specific promotion or discount (e.g. '20% off ends Feb 14'), or null if none"),
      hasDeadline: z.boolean().describe("Whether the campaign is time-sensitive"),
      deadline: z.string().nullable().describe("ISO date string if there's a hard deadline, or null"),
      summary: z.string().describe("2-3 sentence plain-english summary of the user's campaign goals"),
    }),
    execute: async (args) => {
      return JSON.stringify({
        prompt_for_choice: "confirm_start_intake",
        discovery: {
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
