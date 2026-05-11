/**
 * Per-turn intent classifier for Path C's strategist agent. Lightweight —
 * picks one of 5 intents that drive tool-registry phase gating + prompt
 * assembly:
 *
 *   plan_action       — user is filling a gap or moving the plan forward
 *                       ("budget is $50/day", "use product X", "yes do it")
 *   plan_question     — asking ABOUT the in-progress plan ("why $50?",
 *                       "what's our projected CPA?")
 *   educational       — asking to learn a concept ("what's a lookalike?",
 *                       "explain learning phase")
 *   off_topic         — neither planning nor educational ("how's the weather",
 *                       jokes, totally different topic)
 *   resume_planning   — explicit signal to continue the plan after a
 *                       digression ("ok let's continue", "back to the plan")
 *
 * Distinct from classifyMode.js — that's Path A's heavy pre-flight (mode +
 * knowledge_topics + discovery + needs_web_search etc.). This classifier
 * focuses only on intent routing for the strategist's tool gating.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "../core";

const STRATEGIST_INTENTS = ["plan_action", "plan_question", "educational", "off_topic", "resume_planning"];

const intentSchema = z.object({
  intent: z.enum(STRATEGIST_INTENTS),
});

const PROMPT = `Classify the user's message into exactly one strategist intent.

- plan_action: User is providing input that fills a plan field, makes a choice, or commits ("$50/day", "use product Acme", "yes propose it", "change budget to $80", "looks good"). Anything that should mutate the in-progress plan.
- plan_question: User asks ABOUT something already decided in the in-progress plan ("why $50?", "what's our projected CPA?", "what archetype did you pick?"). Plan-grounded questions, no mutation expected.
- educational: User asks to learn a CONCEPT, not specific to their plan ("what's a lookalike audience?", "explain Meta's learning phase", "what's CTR?"). Surfaces knowledge blocks, no plan touch.
- off_topic: Greetings, jokes, weather, totally unrelated topics. Brief acknowledgment + soft return suggested.
- resume_planning: Explicit signal user wants to return to the plan after a digression ("ok continue", "let's get back to it", "back to the plan", "keep going"). Re-renders the current phase's UI.

Tie-breaking: when ambiguous, prefer plan_action over plan_question (the cost of treating a question as input is recoverable; the reverse stalls the plan). Prefer plan_question over educational when the user's pronoun/phrasing references THIS plan ("our budget", "this archetype").`;

const FALLBACK_INTENT = "plan_action";

const RESUME = /^(ok(ay)?|sure|yes|yeah|cool|sounds good|alright)?[\s,]*(let'?s?\s+)?(continue|keep going|go on|back to (the )?plan|resume|carry on|proceed)[\s!?.]*$/i;
const GREETING = /^(hi|hey|hello|howdy|hiya|sup|yo|greetings|good (morning|afternoon|evening))[\s!?.]*$/i;

/**
 * @param {Object} params
 * @param {string} params.content — current user message
 * @param {Array} [params.recentMessages] — last 3-5 messages for context
 * @returns {Promise<{ intent: "plan_action"|"plan_question"|"educational"|"off_topic"|"resume_planning" }>}
 */
export async function classifyStrategistIntent({ content, recentMessages = [] }) {
  const trimmed = (content || "").trim();

  // Fast-path: explicit resume signals.
  if (trimmed.length > 0 && trimmed.length < 60 && RESUME.test(trimmed)) {
    return { intent: "resume_planning" };
  }

  // Fast-path: greetings → off_topic.
  if (trimmed.length > 0 && trimmed.length < 30 && GREETING.test(trimmed)) {
    return { intent: "off_topic" };
  }

  try {
    const recentContext = recentMessages
      .slice(-3)
      .map((m) => `${m.role}: ${(m.content || "").slice(0, 160)}`)
      .join("\n");

    const { object } = await generateObjectWithFallback("fast", {
      schema: intentSchema,
      system: PROMPT,
      prompt: `${recentContext ? `Recent conversation:\n${recentContext}\n\n` : ""}User message: ${content}`,
      maxTokens: 32,
    });
    return object;
  } catch (err) {
    console.warn("[classifyStrategistIntent] failed, using fallback:", err.message);
    return { intent: FALLBACK_INTENT };
  }
}

export const STRATEGIST_INTENT_VALUES = Object.freeze(STRATEGIST_INTENTS);
