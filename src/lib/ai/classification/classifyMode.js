/**
 * LLM-based mode classifier — replaces regex intent detection + agent routing.
 * Fast pre-call that determines which mode Blot should operate in.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "../core";
import { MODES } from "./modeConstants";

const classificationSchema = z.object({
  mode: z.enum(["plan", "analyze", "execute", "converse"]),
  knowledge_topics: z.array(z.string()),
  needs_web_search: z.boolean(),
  needs_extended_thinking: z.boolean(),
});

const CLASSIFIER_PROMPT = `Classify the user's message into exactly one mode:

- plan: User wants to create, plan, or strategize a campaign. Includes budget/audience/creative strategy questions, "run ads", "plan a campaign", "what strategy should I use".
- analyze: User asks about campaign performance, metrics, ROAS, CPA, or wants to review/scale/kill campaigns.
- execute: User wants to push a campaign live, duplicate, update, or take action on an approved plan.
- converse: General questions, education, "what can you do", greetings, off-topic, or anything not clearly plan/analyze/execute.

knowledge_topics: Pick relevant topics from [education, strategic_advice, creative_direction, budget_strategy, funnel_strategy]. Empty array if none.
needs_web_search: true if the message asks about current trends, benchmarks, competitors, "what's working now", platform changes, or industry-specific data.
needs_extended_thinking: true if the message requires deep strategic analysis or complex reasoning.`;

const FALLBACK = {
  mode: MODES.CONVERSE,
  knowledge_topics: [],
  needs_web_search: false,
  needs_extended_thinking: false,
};

/**
 * Classify user message into a mode with deterministic overrides.
 * @param {Object} params
 * @param {string} params.content - Current user message
 * @param {Array} [params.recentMessages] - Last 3-5 messages for context
 * @param {Object} [params.metadata] - Conversation metadata (active_plan_id, campaign_id, intake_state)
 * @returns {Promise<{ mode: string, knowledge_topics: string[], needs_web_search: boolean, needs_extended_thinking: boolean }>}
 */
export async function classifyMode({ content, recentMessages = [], metadata = {} }) {
  // Deterministic overrides — strong signals, no need to waste tokens
  if (metadata.intakeBulkAnswers || metadata.intakeDeferredAnswers) {
    return { ...FALLBACK, mode: MODES.PLAN };
  }
  if (metadata.campaign_id) {
    return { ...FALLBACK, mode: MODES.ANALYZE };
  }

  // Bias toward execute when plan is approved
  const planApproved = metadata.active_plan_id && metadata.plan_status === "approved";

  try {
    const recentContext = recentMessages
      .slice(-5)
      .map((m) => `${m.role}: ${m.content?.slice(0, 200)}`)
      .join("\n");

    const { object } = await generateObjectWithFallback("fast", {
      schema: classificationSchema,
      system: CLASSIFIER_PROMPT,
      prompt: `${recentContext ? `Recent conversation:\n${recentContext}\n\n` : ""}${planApproved ? "[Context: User has an approved campaign plan ready to execute]\n\n" : ""}User message: ${content}`,
      maxTokens: 256,
    });

    return object;
  } catch (err) {
    console.warn("[classifyMode] Classifier failed, using fallback:", err.message);
    return FALLBACK;
  }
}
