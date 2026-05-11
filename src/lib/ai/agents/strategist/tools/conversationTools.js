/**
 * Conversation tools — how the agent gathers what's missing.
 *
 * `ask_user`: agent decides a question is the right move. Renders as plain
 *   chat text (no card). Use when the answer is something only the user
 *   knows (budget ceiling, KPI priority, blackout dates, risk tolerance).
 *
 * `request_panel`: agent decides connecting an integration is faster than
 *   typing. Renders as a single card with multiple buttons + "answer in
 *   chat" fallback. Use when the missing data lives in Shopify, Meta, or
 *   the brand kit panel.
 *
 * NOTE: Path B's `update_working_draft` was removed in Phase 7 — Path C
 * uses the typed update_* tools in updateInputs.js which write to
 * metadata.working_draft.user_inputs (not the legacy `working_draft` column).
 */

import { tool } from "ai";
import { z } from "zod";

export function createConversationTools(ctx) {
  return {
    ask_user: tool({
      description: "Ask the user a single high-leverage question that materially " +
        "changes the plan. Skip questions when context already has the answer. " +
        "Phrase the question short and specific. The `why_asking` is shown to " +
        "the user as a one-line reason — keep it honest and tight. " +
        "`chat_reasoning` is REQUIRED and streamed as your chat reply.",
      inputSchema: z.object({
        question: z.string().min(4).max(200),
        why_asking: z.string().min(4).max(140),
        suggested_answers: z.array(z.string()).max(4).optional()
          .describe("Optional 2-4 quick-pick answers the user can click instead of typing."),
        chat_reasoning: z.string().min(40).max(1200).describe(
          "REQUIRED. Streamed as chat content automatically — do NOT also " +
          "write this in your text. Min 40 chars enforces real reasoning.\n\n" +
          "FORMAT (matches the Output format STRUCTURE rules):\n" +
          "- DEFAULT: short opener sentence + 2-4 bullets when listing options, " +
          "trade-offs, or reasoning steps. Do NOT write paragraph walls.\n" +
          "- One-line answer is fine when the truth is one sentence (e.g. " +
          "'Need product price and margin before I can size the plan.').\n" +
          "- Multi-section content (2+ distinct topics): use **bold sub-heads** " +
          "like **What's pending** / **Why this matters** / **My default**. " +
          "Never use # / ## / ### markdown headers.\n" +
          "- **Bold the key numbers** ($300/day, $42 CPA, 50 events).\n" +
          "- Cap paragraphs at 3 sentences. Past that, switch to bullets.\n" +
          "- Don't mix prose and bullets in the same passage — pick one.\n\n" +
          "CONTENT: what's pending, why this question matters, what your " +
          "default would be if the user doesn't answer."
        ),
      }),
      execute: async ({ chat_reasoning, ...args }) => {
        if (ctx.emitSSE) {
          ctx.emitSSE({ type: "strategist_ask", ...args });
        }
        // Reasoning returned in result; runStrategist emits + appends to
        // fullContent. Same routing pattern as request_intake_card.
        return JSON.stringify({ ok: true, asked: true, chat_reasoning });
      },
    }),

    request_panel: tool({
      description: "Surface a card asking the user to connect or update an " +
        "integration. Use when missing data lives in a panel (Shopify catalog, " +
        "Meta account, brand kit, products) and connecting is faster than " +
        "typing. Always include the chat-fallback option — the user picks. " +
        "Single card, multiple panels in one prompt is fine.",
      inputSchema: z.object({
        panels: z.array(z.enum(["shopify", "meta", "brand_kit", "products", "customers", "business_economics"]))
          .min(1).max(4),
        fields_needed: z.array(z.string()).min(1)
          .describe("Plain-English description of what's missing, e.g. ['hero product', 'AOV', 'profit margin']."),
        why: z.string().min(8).max(200)
          .describe("One sentence: why connecting unblocks the plan."),
        allow_chat_fallback: z.boolean().default(true),
      }),
      execute: async (args) => {
        if (ctx.emitSSE) {
          ctx.emitSSE({ type: "strategist_panel_request", ...args });
        }
        return JSON.stringify({ ok: true, surfaced: true, panel_request: args });
      },
    }),
  };
}
