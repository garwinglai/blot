/**
 * ask_product_images tool — prompts the UI to show "I have no images" choice.
 * AI calls this after audience type is Fresh, before propose_campaign_draft.
 */

import { tool } from "ai";
import { z } from "zod";

export function createAskProductImagesTool() {
  return tool({
    description:
      "Call IMMEDIATELY in the same response when user selects Fresh—do not wait for them to reprompt. " +
      "Use when: AUDIENCE TYPE is Fresh, user wants to create a campaign, PRODUCT IMAGES not yet set. " +
      "You MUST present all three options: (1) drag images into the chat, (2) type @ to tag assets from their library, OR (3) select 'I have no product images' in the UI. " +
      "Always mention all three so the user knows their choices. One brief intro, then call.",
    inputSchema: z.object({}),
    execute: async () => {
      return JSON.stringify({
        prompt_for_choice: "product_images",
        display_text: "Which products do you want to advertise?",
      });
    },
  });
}
