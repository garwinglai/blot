/**
 * Unified per-turn classifier. One LLM call routes the turn to either the
 * strategist agent (campaign creation / planning / consultative grounded
 * questions) or Path A (analyze / generic education / off-topic).
 *
 * Replaces:
 *   - classifyMode.js (Path A's 3-mode pre-call)
 *   - classifyStrategistIntent.js (Path C's 5-intent gate inside runStrategist)
 *
 * Vocabulary (8 intents):
 *   campaign_creation     → strategist (gather/advisor depending on state)
 *   plan_action           → strategist (current phase)
 *   plan_question         → strategist (current phase)
 *   consultative_question → strategist (advisor mode) — pre-plan but
 *                            business-grounded ("what budget?", "what audience?")
 *   educational           → strategist (advisor) when working_draft exists OR
 *                            answer is business-grounded; else Path A
 *   analyze               → Path A (performance Q, scale/kill/pause campaigns)
 *   off_topic             → Path A (chitchat / unrelated)
 *   resume_planning       → strategist (current phase) — explicit "back to plan"
 *
 * Why one classifier, not two: avoids redundant LLM calls, makes the routing
 * decision explicit at the route boundary, lets the strategist focus on
 * planning rather than re-classifying intent internally.
 *
 * Why Haiku-tier (fast): classification is a constrained schema choice with
 * tight max_tokens. Haiku-4.5 hits >95% accuracy on these intent boundaries
 * with ~10x lower latency and cost than Sonnet.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "../core";

// ── Vocabulary ───────────────────────────────────────────────────────────

export const INTENTS = Object.freeze([
  "campaign_creation",
  "plan_action",
  "plan_question",
  "consultative_question",
  "educational",
  "analyze",
  "off_topic",
  "resume_planning",
]);

const intentSchema = z.object({
  intent: z.enum(INTENTS),
  // Optional Path A fields — populated when the classifier routes to Path A.
  // The strategist ignores these; route handler reads them when dispatching
  // to runStreamController. Always-included fields rather than .optional()
  // because Zod's optional() with structured generation occasionally
  // confuses smaller models into omitting them entirely; we just default
  // to empty/false.
  knowledge_topics: z.array(z.string()).default([]),
  needs_web_search: z.boolean().default(false),
  needs_help_response: z.boolean().default(false),
});

// ── Prompt ───────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an intent router for Blot, an AI ad agency. Classify the user's message into exactly ONE intent.

The key distinctions:

ACTION vs QUESTION:
- "I want to run ads" / "let's launch a campaign" / "set up ads for X" → campaign_creation (intent to ACT)
- "What's a good budget?" / "How much should I spend?" → consultative_question (asking for grounded advice)
- "What's CTR?" → educational (asking to learn a concept)

BUSINESS-GROUNDED vs TEXTBOOK:
- Questions whose answer depends on the user's specific business (margins, AOV, niche, geo, past data) → consultative_question
- Questions whose answer is the same for any user → educational

The intents:

- campaign_creation: User wants to START or LAUNCH a new campaign. Action intent. Examples: "let's run ads", "I want to launch a campaign", "set up ads for the Snowboard", "I have $100, let's run ads", "push live", "go live with X". If they mention a budget/product AND signal action, this is campaign_creation.

- plan_action: User is mid-plan and providing input that fills a plan field, makes a choice, or commits. Examples: "$50/day", "use product X", "yes", "looks good", "do it", "approve", "change budget to $80", "make it 14 days". Anything that should mutate the in-progress plan.

- plan_question: User asks ABOUT something already in their in-progress plan. Pronoun/phrasing references "our plan", "this plan", "why $50", "what's our CPA?". Plan-grounded, no mutation expected.

- consultative_question: User asks for advice that depends on THEIR specific business — budget, audience, ROAS targets, learning phase math, whether ads are worth it for them. Examples: "what budget should I spend?", "what audience should I target?", "is Meta ads worth it for my business?", "how long until I see results?", "what's a good ROAS to aim for?", "should I use CBO or ABO for my catalog?". The user is NOT yet creating a plan, but the answer requires their business context to be useful.

- educational: User asks to learn a CONCEPT in a way that doesn't depend on their specific numbers. Examples: "what's CTR?", "explain Meta's learning phase", "what is CBO?", "what's the difference between cold and retargeting?", "what is Meta Ads Manager?". Textbook answers, same for any user.

- analyze: User asks about EXISTING campaign performance, metrics, ROAS, CPA, or wants to scale/pause/kill/duplicate live campaigns. Examples: "how's my campaign doing?", "what's my ROAS?", "should I scale this?", "pause the snowboard campaign", "why is this underperforming?".

- off_topic: Greetings, jokes, weather, gratitude, totally unrelated topics. Examples: "hi", "thanks", "lol", "what's the weather?", "tell me a joke".

- resume_planning: Explicit signal user wants to return to the plan after a digression. Examples: "ok continue", "let's get back to the plan", "back to it", "keep going".

Tie-breaking rules:
1. When ambiguous between consultative_question and educational, prefer consultative_question — the cost of giving a grounded answer to a generic question is small; the cost of giving a generic answer to a grounded question is bad UX (sounds authoritative but wrong for them).
2. When ambiguous between campaign_creation and consultative_question, look at the verb. "let's run ads" / "set up" / "launch" = action = campaign_creation. "what budget" / "how much" / "should I" = question = consultative_question.
3. When ambiguous between plan_action and plan_question, prefer plan_action (treating a question as input is recoverable; the reverse stalls the plan).
4. When the user is mid-plan (working_draft exists in context hint) and asks ANY business-relevant question, prefer consultative_question or plan_question over educational.

Also extract (only when intent is analyze, educational, or off_topic — leave defaults otherwise):
- knowledge_topics: pick from [education, strategic_advice, creative_direction, budget_strategy, funnel_strategy, objective_budget_guidance, meta_platform_setup]. Empty array if none apply. Pick meta_platform_setup when the user asks about Meta platform operations: Business Manager / Ads Manager setup, ad account creation, pixel install, Conversions API, page connection, domain verification, AEM, user roles or partner access, payment methods, billing, spend limits, or any "how do I set up / connect / configure / fix" question on the Meta side.
- needs_web_search: true if the answer requires current data (latest trends, platform changes, competitor info, "what's working now in 2026").
- needs_help_response: true if the user is asking how Blot works ("what can you do", "how does this work", "help", "what is Blot").`;

const FALLBACK = {
  intent: "plan_action",
  knowledge_topics: [],
  needs_web_search: false,
  needs_help_response: false,
};

// ── Deterministic fast-paths (skip the LLM call) ─────────────────────────

const RESUME = /^(ok(ay)?|sure|yes|yeah|cool|sounds good|alright)?[\s,]*(let'?s?\s+)?(continue|keep going|go on|back to (the )?plan|resume|carry on|proceed)[\s!?.]*$/i;
const GREETING = /^(hi|hey|hello|howdy|hiya|sup|yo|greetings|good (morning|afternoon|evening))[\s!?.]*$/i;
const ACK = /^(thanks?|thank you|thx|ty|cool|ok(ay)?|got it|great|nice|awesome|perfect|sounds good|understood|no(pe)?|nah|never ?mind|cancel)[\s!?.]*$/i;
const HELP = /^(what (can|do) you do|how do(es)? (blot|this|it) work|help( me)?|what is (blot|this)|tell me about (blot|yourself)|what('?s| is) blot)[\s!?.]*$/i;

function tryFastPath(content) {
  const trimmed = (content || "").trim();
  if (!trimmed) return null;

  if (trimmed.length < 60 && RESUME.test(trimmed)) {
    return { ...FALLBACK, intent: "resume_planning" };
  }
  if (trimmed.length < 60 && HELP.test(trimmed)) {
    return { ...FALLBACK, intent: "off_topic", needs_help_response: true };
  }
  if (trimmed.length < 30 && (GREETING.test(trimmed) || ACK.test(trimmed))) {
    return { ...FALLBACK, intent: "off_topic" };
  }
  return null;
}

// ── Deterministic metadata overrides ─────────────────────────────────────

/**
 * Some conversation states force a particular intent regardless of message
 * content. These are strong signals — no need to spend tokens classifying.
 *
 *   - campaign_id — conversation is anchored to a specific live campaign;
 *     the user is asking about it → analyze.
 *
 * Returns a full classification or null.
 */
function tryMetadataOverride({ campaign_id }) {
  if (campaign_id) {
    return { ...FALLBACK, intent: "analyze" };
  }
  return null;
}

// ── Main entry point ─────────────────────────────────────────────────────

/**
 * @typedef {Object} TurnClassification
 * @property {"campaign_creation"|"plan_action"|"plan_question"|"consultative_question"|"educational"|"analyze"|"off_topic"|"resume_planning"} intent
 * @property {string[]} knowledge_topics — Path A topic hints (analyze/educational/off_topic)
 * @property {boolean} needs_web_search
 * @property {boolean} needs_help_response
 */

/**
 * @param {Object} params
 * @param {string} params.content — current user message
 * @param {Array} [params.recentMessages] — last 3-5 messages for context
 * @param {Object} [params.metadata] — { has_working_draft, active_plan_id, campaign_id }
 * @returns {Promise<TurnClassification>}
 */
export async function classifyTurn({ content, recentMessages = [], metadata = {} }) {
  // 1. Metadata-driven overrides first (cheap, deterministic).
  const metaOverride = tryMetadataOverride(metadata);
  if (metaOverride) return metaOverride;

  // 2. Regex fast-paths for short canonical messages.
  const fastPath = tryFastPath(content);
  if (fastPath) return fastPath;

  // 3. LLM classifier on the fast tier (Haiku).
  try {
    const recentContext = recentMessages
      .slice(-5)
      .map((m) => `${m.role}: ${(m.content || "").slice(0, 200)}`)
      .join("\n");

    const hasWorkingDraft = !!metadata?.has_working_draft;
    const hasActivePlan = !!metadata?.active_plan_id;
    const contextHints = [];
    if (hasWorkingDraft) {
      contextHints.push("[CONTEXT HINT: user has a working_draft in progress. Prefer plan_action/plan_question over educational for business-grounded asks.]");
    } else if (hasActivePlan) {
      contextHints.push("[CONTEXT HINT: user has an active plan. Modifications route as plan_action.]");
    }

    const { object } = await generateObjectWithFallback("fast", {
      schema: intentSchema,
      system: SYSTEM_PROMPT,
      prompt: [
        recentContext ? `Recent conversation:\n${recentContext}` : "",
        contextHints.join("\n"),
        `User message: ${content}`,
      ].filter(Boolean).join("\n\n"),
      maxTokens: 128,
    });
    return object;
  } catch (err) {
    console.warn("[classifyTurn] failed, using fallback:", err.message);
    return { ...FALLBACK };
  }
}

// ── Routing helper ───────────────────────────────────────────────────────

/**
 * Given an intent + conversation state, decide whether this turn routes to
 * the strategist agent or to Path A (runStreamController). Centralized so
 * the route handler and any consumers (tests, debug tooling) agree.
 */
export function routesToStrategist(intent, { hasWorkingDraft = false } = {}) {
  if (intent === "campaign_creation"
   || intent === "plan_action"
   || intent === "plan_question"
   || intent === "consultative_question"
   || intent === "resume_planning") {
    return true;
  }
  // Educational with an active plan → strategist (mid-plan grounded answer).
  if (intent === "educational" && hasWorkingDraft) return true;
  return false;
}

/**
 * Derive which strategist mode/phase to use for this turn. The strategist's
 * own phase machine still drives flow once inside (gather → warnings_review
 * → ... → emit), but the entry mode tells it whether to seed a fresh plan,
 * resume one, or run advisor mode (no working_draft, no gap classification).
 *
 *   advisor      — pre-plan, business-grounded question, no working_draft seeded
 *   gather       — explicit campaign_creation start, working_draft seeded fresh
 *   resume       — existing working_draft, continue current phase
 *
 * @returns {"advisor" | "gather" | "resume"}
 */
export function deriveStrategistMode(intent, { hasWorkingDraft = false } = {}) {
  if (hasWorkingDraft) return "resume";
  if (intent === "consultative_question") return "advisor";
  if (intent === "educational") return "advisor";
  if (intent === "campaign_creation") return "gather";
  // plan_action / plan_question / resume_planning without a working_draft —
  // unusual but the strategist will seed one and proceed.
  return "gather";
}
