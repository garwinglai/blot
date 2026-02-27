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
      "IMPORTANT: You MUST write a text message BEFORE calling this tool. Explain what you're asking — e.g. 'Let's pick a starting point. Choose the option that fits you best.' " +
      "NEVER call this tool without accompanying text. The UI shows Fresh vs Lookalike options below your message.",
    inputSchema: z.object({}),
    execute: async () => {
      return JSON.stringify({
        prompt_for_choice: "audience_type",
        display_text: "Which describes you?",
      });
    },
  });
}
