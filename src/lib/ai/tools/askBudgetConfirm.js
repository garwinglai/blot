/**
 * ask_budget_confirm tool — prompts the UI to show "Continue with budget?" (Yes / No).
 * AI calls when budget is below recommended; user must confirm before audience type step.
 */

import { tool } from "ai";
import { z } from "zod";

export function createAskBudgetConfirmTool() {
  return tool({
    description:
      "REQUIRED when budget is BELOW recommended. You MUST call this tool to show the Yes/No choice chips. " +
      "Write the budget education in your text (explain it's below recommended but they can continue if they wish), then call this tool. " +
      "The UI displays 'Yes, continue' and 'No, suggest alternatives' only when you call this tool. Do NOT call ask_audience_type until they confirm.",
    inputSchema: z.object({
      budget_display: z.string().optional().describe("e.g. '$20/day' for display"),
      recommended_display: z.string().optional().describe("e.g. '$100/day' for suggestions if they say No"),
      budget_cents: z.number().int().optional().describe("Budget in cents (for persistence)"),
      recommended_cents: z.number().int().optional().describe("Recommended budget in cents (for suggestions)"),
    }),
    execute: async (args) => {
      return JSON.stringify({
        prompt_for_choice: "budget_confirm",
        display_text: "Do you want to continue with this budget?",
        budget_display: args?.budget_display,
        recommended_display: args?.recommended_display,
        budget_cents: args?.budget_cents,
        recommended_cents: args?.recommended_cents,
      });
    },
  });
}
