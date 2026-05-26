/**
 * LLM-based mode classifier — replaces regex intent detection + agent routing.
 * Fast pre-call that determines which mode Blot should operate in.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "../core";
import { MODES } from "./modeConstants";

const classificationSchema = z.object({
  // NOTE: "execute" mode removed — campaign execution tools are disabled until
  // the full strategy pipeline (intake → plan → approve → push) is wired.
  // Messages that would have been "execute" now route to "converse".
  mode: z.enum(["plan", "analyze", "converse"]),
  knowledge_topics: z.array(z.string()),
  needs_web_search: z.boolean(),
  needs_extended_thinking: z.boolean(),
  needs_data_consult: z.boolean(),
  needs_help_response: z.boolean(),
  discovery: z.object({
    occasion: z.string().nullable().describe("Why they want to run ads, or null if not mentioned"),
    offer: z.string().nullable().describe("Any promo/discount mentioned, or null"),
    has_deadline: z.boolean().nullable().describe("Whether a deadline was mentioned, or null if unknown"),
    deadline: z.string().nullable().describe("Deadline date if mentioned, or null"),
  }).nullable().describe("Only extract when mode is plan. null for other modes."),
});

const CLASSIFIER_PROMPT = `Classify the user's message into exactly one mode:

- plan: User expresses intent to CREATE, START, SET UP, or RUN a new campaign. They want to take action, not just ask questions. This includes "push live", "launch", "run now", "go ahead and start". Examples: "run ads", "let's create a campaign", "I want to launch ads", "set up a campaign with $100", "let's get started with advertising", "I have $100, let's run some ads", "push it live", "run now". If the user mentions a budget AND expresses desire to start/run/create, this is plan.
- analyze: User asks about existing campaign performance, metrics, ROAS, CPA, or wants to review/scale/kill campaigns.
- converse: General questions, strategy advice, education, "what should my budget be", "how do ads work", greetings, off-topic. If the user is ASKING about ads/campaigns/budget/strategy but not expressing intent to create one right now, this is converse.

IMPORTANT: The key distinction between plan and converse is ACTION INTENT vs QUESTION.
"I have $100, let's run some ads" = plan (wants to act). "What's the best strategy for a $100 ad budget?" = converse (asking a question).

knowledge_topics: Pick relevant topics from [education, strategic_advice, creative_direction, budget_strategy, funnel_strategy, objective_budget_guidance, meta_platform_setup]. Empty array if none. Pick objective_budget_guidance when the user discusses which objective/goal to use, whether their budget is enough, Sales vs Traffic vs Leads, or campaign strategy tied to their business type. Pick meta_platform_setup when the user asks about Meta platform operations: Business Manager / Ads Manager setup, ad account, pixel install, Conversions API, page connection, domain verification, AEM, user roles or partner access, payment methods, billing, spend limits, or any "how do I set up / connect / configure / fix" question on the Meta side.
needs_web_search: true if the message asks about current trends, benchmarks, competitors, "what's working now", platform changes, or industry-specific data.
needs_extended_thinking: true if the message requires deep strategic analysis or complex reasoning.
needs_data_consult: true if answering well requires the user's specific product data, margins, sales numbers, campaign metrics, or budget math. Examples: "is my budget enough?", "which product should I advertise?", "generate hooks for my products", "how are my ads doing?", "what's my break-even?". false for pure education ("what is ROAS?"), general strategy, or greetings. When unsure, set false.
needs_help_response: true if the user is asking what Blot can do, how to use it, "help", "getting started", or similar onboarding questions.

discovery: ONLY populate when mode is "plan". Extract from the current message AND recent conversation:
- occasion: Why they want to run ads. "new product", "product launch", "sale", "clearance", "holiday", "Valentine's Day", "testing demand", "grow sales", "grand opening", etc. null if not mentioned.
- offer: Any specific promotion. "20% off", "free shipping", "buy one get one", "bundle deal", "$10 off", etc. null if not mentioned.
- has_deadline: true if they mention a deadline or time-sensitive event (holiday, "ends Friday", specific date). null if unclear.
- deadline: The actual date or event if mentioned ("February 14", "this weekend", "April 30"). null if not mentioned.
Set discovery to null when mode is not "plan".`;

const FALLBACK = {
  mode: MODES.CONVERSE,
  knowledge_topics: [],
  needs_web_search: false,
  needs_extended_thinking: false,
  needs_data_consult: false,
  needs_help_response: false,
  discovery: null,
};

/**
 * Classify user message into a mode with deterministic overrides.
 * @param {Object} params
 * @param {string} params.content - Current user message
 * @param {Array} [params.recentMessages] - Last 3-5 messages for context
 * @param {Object} [params.metadata] - Conversation metadata (active_plan_id, campaign_id)
 * @returns {Promise<{ mode: string, knowledge_topics: string[], needs_web_search: boolean, needs_extended_thinking: boolean }>}
 */
export async function classifyMode({ content, recentMessages = [], metadata = {} }) {
  // Deterministic override — campaign_id anchors the conversation to a live
  // campaign so the user is implicitly asking about it.
  if (metadata.campaign_id) {
    return { ...FALLBACK, mode: MODES.ANALYZE };
  }

  // Deterministic fast-path for trivially classifiable CONVERSE messages
  // Strict anchored regexes on short messages to avoid false positives
  const fastResult = tryFastConverse(content);
  if (fastResult) return fastResult;

  const hasActivePlan = !!metadata.active_plan_id;

  try {
    const recentContext = recentMessages
      .slice(-5)
      .map((m) => `${m.role}: ${m.content?.slice(0, 200)}`)
      .join("\n");

    let contextHints = "";
    if (hasActivePlan) {
      contextHints = "[Context: User has an active campaign plan. If they want to modify budget, objective, audience, creative, or any plan field, classify as 'plan' so the update tool can be used.]\n\n";
    }

    const { object } = await generateObjectWithFallback("fast", {
      schema: classificationSchema,
      system: CLASSIFIER_PROMPT,
      prompt: `${recentContext ? `Recent conversation:\n${recentContext}\n\n` : ""}${contextHints}User message: ${content}`,
      maxTokens: 256,
    });

    return object;
  } catch (err) {
    console.warn("[classifyMode] Classifier failed, using fallback:", err.message);
    return FALLBACK;
  }
}

// ── Deterministic CONVERSE fast-path ─────────────────────────────────

const GREETING = /^(hi|hey|hello|howdy|hiya|what'?s up|sup|yo|greetings|good (morning|afternoon|evening))[\s!?.]*$/i;
const HELP = /^(what (can|do) you do|how do(es)? (blot|this|it) work|help( me)?|what is (blot|this)|tell me about (blot|yourself)|what('?s| is) blot)[\s!?.]*$/i;
const ACK = /^(thanks?|thank you|thx|ty|cool|ok(ay)?|got it|great|nice|awesome|perfect|sounds good|understood|no(pe)?|nah|never ?mind|cancel)[\s!?.]*$/i;

function tryFastConverse(content) {
  const trimmed = content.trim();
  if (trimmed.length > 60) return null;
  if (HELP.test(trimmed)) {
    return { ...FALLBACK, needs_help_response: true };
  }
  if (GREETING.test(trimmed) || ACK.test(trimmed)) {
    return { ...FALLBACK };
  }
  return null;
}
