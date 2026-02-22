/**
 * ask_audience_type tool — prompts the UI to show Fresh vs Lookalike choice chips.
 * AI calls this when it needs to ask; the tool returns a marker for the frontend.
 */

import { tool } from "ai";
import { z } from "zod";

export function createAskAudienceTypeTool() {
  return tool({
    description:
      "Call when budget is collected—call IMMEDIATELY in the same response, do not wait for user to reprompt. " +
      "Use when: AUDIENCE TYPE not set, user wants to create a campaign, budget is known. " +
      "Ask how they want to get started, then call. The UI shows Fresh vs Lookalike options.",
    inputSchema: z.object({}),
    execute: async () => {
      return JSON.stringify({
        prompt_for_choice: "audience_type",
        display_text: "Which describes you?",
      });
    },
  });
}
