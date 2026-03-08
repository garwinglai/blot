/**
 * record_intake_answer tool — persists a single intake answer to conversation metadata.
 * Called by the Plan Agent after each of the 4 intake questions is answered.
 * Enables resume across sessions.
 */

import { tool } from "ai";
import { z } from "zod";
import { updateIntakeAnswer, getNextUnansweredQuestion, createInitialIntakeState } from "@/lib/ads/business/intakeState";

export function createRecordIntakeAnswerTool(context) {
  const { supabase, userId, conversationId } = context;

  return tool({
    description:
      "Record a user's answer to an intake question. Call after each question is answered and validated. " +
      "Persists to conversation metadata so the user can resume later.",
    inputSchema: z.object({
      question: z.enum(["goal", "budget", "products", "landing_page", "margin"]).describe("Which intake question was answered"),
      // Goal fields
      goal_value: z.string().optional().describe("User's stated goal (e.g. 'I want more summer sales')"),
      // Budget fields
      total_budget_cents: z.number().int().positive().optional().describe("Total budget in cents"),
      daily_budget_cents: z.number().int().positive().optional().describe("Computed daily budget in cents"),
      duration_days: z.number().int().positive().optional().describe("Recommended campaign duration"),
      // Product fields
      product_ids: z.array(z.string()).optional().describe("Selected product/asset IDs"),
      image_urls: z.array(z.string()).optional().describe("Selected product image URLs"),
      // Landing page fields
      landing_page_url: z.string().optional().describe("Landing page URL for the campaign"),
      // Margin fields
      margin_percent: z.number().min(0).max(100).optional().describe("Profit margin percentage"),
      // Common
      raw_text: z.string().optional().describe("The user's original message text"),
    }),
    execute: async (args) => {
      try {
        if (!supabase || !userId || !conversationId) {
          return JSON.stringify({ error: "Missing context", next_question: null });
        }

        // Load current conversation metadata
        const { data: conv, error: fetchErr } = await supabase
          .from("conversations")
          .select("metadata")
          .eq("id", conversationId)
          .eq("user_id", userId)
          .single();

        if (fetchErr) {
          console.error("[record_intake_answer] fetch error:", fetchErr.message);
          return JSON.stringify({ error: fetchErr.message, next_question: null });
        }

        const meta = conv?.metadata || {};
        const currentIntake = meta.intake_state || createInitialIntakeState();

        // Build answer data based on question type
        const answerData = { raw: args.raw_text || "" };
        switch (args.question) {
          case "goal":
            answerData.value = args.goal_value || args.raw_text || "";
            break;
          case "budget":
            answerData.totalCents = args.total_budget_cents || 0;
            answerData.dailyCents = args.daily_budget_cents || 0;
            answerData.durationDays = args.duration_days || 14;
            break;
          case "products":
            answerData.productIds = args.product_ids || [];
            answerData.imageUrls = args.image_urls || [];
            break;
          case "landing_page":
            answerData.value = args.landing_page_url || args.raw_text || "";
            break;
          case "margin":
            answerData.percent = args.margin_percent ?? 40;
            break;
        }

        const updatedIntake = updateIntakeAnswer(currentIntake, args.question, answerData);

        // Persist updated intake state
        const { error: updateErr } = await supabase
          .from("conversations")
          .update({
            metadata: { ...meta, intake_state: updatedIntake },
            updated_at: new Date().toISOString(),
          })
          .eq("id", conversationId)
          .eq("user_id", userId);

        if (updateErr) {
          console.error("[record_intake_answer] update error:", updateErr.message);
          return JSON.stringify({ error: updateErr.message, next_question: null });
        }

        const nextQuestion = getNextUnansweredQuestion(updatedIntake);
        return JSON.stringify({
          success: true,
          question: args.question,
          next_question: nextQuestion,
          all_answered: nextQuestion === null,
        });
      } catch (err) {
        console.error("[record_intake_answer] unexpected error:", err);
        return JSON.stringify({ error: err.message || "Unexpected error", next_question: null });
      }
    },
  });
}
