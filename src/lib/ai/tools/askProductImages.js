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
      "Ask which products they want to advertise. Advise: drag images into the chat or type @ to tag assets from their library. " +
      "The UI shows an 'I have no product images' option. One brief intro, then call.",
    inputSchema: z.object({}),
    execute: async () => {
      return JSON.stringify({
        prompt_for_choice: "product_images",
        display_text: "Which products do you want to advertise?",
      });
    },
  });
}
