/**
 * set_budget_clarification tool — AI calls when it infers budget period from user reply.
 * Used when user clarifies e.g. "daily", "the first one", "option 2" after budget question.
 * Returns structured data for streamHandler to persist to business_profile.
 */

import { tool } from "ai";
import { z } from "zod";

export function createSetBudgetClarificationTool() {
  return tool({
    description:
      "Call when user CLARIFIES their budget period after you asked (e.g. 'Is that $X/day or $X total?'). " +
      "Use when they say: 'daily', 'the first one', 'option 1', 'per day', 'weekly', 'option 2', 'monthly', 'total', 'the full amount', etc. " +
      "Pass the amount from their ORIGINAL message (e.g. they said '$50' earlier, reply 'daily' → amount_cents: 5000, period: daily). " +
      "Call in the SAME response as ask_audience_type—do not wait for another message.",
    inputSchema: z.object({
      amount_cents: z.number().int().positive().describe("Budget amount in cents (from user's original message)"),
      period: z
        .enum(["daily", "weekly", "monthly", "lifetime"])
        .describe("Inferred period from their clarification reply"),
    }),
    execute: async ({ amount_cents, period }) => {
      return JSON.stringify({ budget_clarification: { amountCents: amount_cents, period } });
    },
  });
}
