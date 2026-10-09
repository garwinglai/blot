/**
 * LLM-based mode classifier — replaces regex intent detection + agent routing.
 * Fast pre-call that determines which mode Blot should operate in.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "../core";
import { MODES } from "./modeConstants";

// Exported for the model comparison the note in classifyMode refers to.
export const classificationSchema = z.object({
  // NOTE: "execute" mode removed — campaign execution tools are disabled until
  // the full strategy pipeline (intake → plan → approve → push) is wired.
  // Messages that would have been "execute" now route to "converse".
  mode: z.enum(["plan", "analyze", "converse"]),
  knowledge_topics: z.array(z.string()),
  needs_extended_thinking: z.boolean(),
  needs_data_consult: z.boolean(),
  needs_help_response: z.boolean(),
  // Only meaningful when a plan already exists in this conversation, or a
  // campaign is open on screen beside it. True when the user wants a
  // SEPARATE/NEW campaign rather than to work on that one. Drives the
  // deterministic "Edit current plan / Start new campaign" card, and whether a
  // campaign asked for over one that is open starts a new build.
  new_campaign_intent: z.boolean(),
  discovery: z.object({
    occasion: z.string().nullable().describe("Why they want to run ads, or null if not mentioned"),
    offer: z.string().nullable().describe("Any promo/discount mentioned, or null"),
    has_deadline: z.boolean().nullable().describe("Whether a deadline was mentioned, or null if unknown"),
    deadline: z.string().nullable().describe("Deadline date if mentioned, or null"),
  }).nullable().describe("Only extract when mode is plan. null for other modes."),
});

export const CLASSIFIER_PROMPT = `Classify the user's message into exactly one mode:

- plan: User expresses intent to CREATE, START, SET UP, or RUN a new campaign. They want to take action, not just ask questions. This includes "push live", "launch", "run now", "go ahead and start". Examples: "run ads", "let's create a campaign", "I want to launch ads", "set up a campaign with $100", "let's get started with advertising", "I have $100, let's run some ads", "push it live", "run now". If the user mentions a budget AND expresses desire to start/run/create, this is plan.
- analyze: User asks about existing campaign performance, metrics, ROAS, CPA, or wants to review/scale/kill campaigns.
- converse: General questions, strategy advice, education, "what should my budget be", "how do ads work", greetings, off-topic. Also every request to MAKE A CREATIVE (see below). If the user is ASKING about ads/campaigns/budget/strategy but not expressing intent to create one right now, this is converse.

IMPORTANT — an AD CREATIVE is not an AD CAMPAIGN, and the word "ad" alone does not tell you which one they mean.
A CREATIVE is the artwork: the image, the video, the headline, the copy. Making one costs a few cents and launches nothing.
A CAMPAIGN is the spend: budget, audience, objective, schedule, and a live thing on Meta that charges the user money.
Asking for a creative is converse. Asking to set up or run a campaign is plan.
- "generate an ad", "make me an ad", "design a creative", "I need a new visual", "another version of this ad", "give me 3 ad images" = converse (they want artwork)
- "run ads", "set up a campaign", "launch with $50/day", "let's start advertising" = plan (they want spend)

THE TIE-BREAK, when a message says "ad" or "ads" and you genuinely cannot tell: if it names NO budget, NO audience, NO schedule and NO launch, read it as a creative request and answer converse. A bare "generate an ad" is someone asking for a picture, not for a media plan — someone who wants to spend money says so.

The plan/converse line is NOT "action intent vs question". A request to make a creative is action intent and is still converse. The line is CAMPAIGN vs everything else.
"I have $100, let's run some ads" = plan (wants spend). "What's the best strategy for a $100 ad budget?" = converse (asking a question). "Generate an ad" = converse (wants artwork).

A CONTINUATION IS NOT NEW INTENT. Some messages are only an ANSWER to the question the assistant just asked, and carry no intent of their own: "yes", "yeah", "yep", "no", "you make the call", "you pick", "sure", "sounds good", "looks ok", "go ahead", "do it", "whatever you think", "the first one", "option 2", a bare number. A bare "yes" is the most common of these and the easiest to over-read: it is an ANSWER, never a request to start something. Classify these as whatever the conversation was ALREADY doing — read the assistant's last message in the recent context and inherit its job. Never classify a continuation on its own words. "You make the call" after the assistant asked which ad angle to use is converse, because the thing being decided is a picture; the same words after the assistant asked what daily budget to run are plan. On its own it means nothing, and reading it as a fresh campaign request is how a request to draw one ad became a media plan two turns later.

knowledge_topics: Pick relevant topics from [education, strategic_advice, creative_direction, budget_strategy, funnel_strategy, objective_budget_guidance, meta_platform_setup]. Empty array if none. Pick objective_budget_guidance when the user discusses which objective/goal to use, whether their budget is enough, Sales vs Traffic vs Leads, or campaign strategy tied to their business type. Pick meta_platform_setup when the user asks about Meta platform operations: Business Manager / Ads Manager setup, ad account, pixel install, Conversions API, page connection, domain verification, AEM, user roles or partner access, payment methods, billing, spend limits, or any "how do I set up / connect / configure / fix" question on the Meta side.
needs_extended_thinking: true if the message requires deep strategic analysis or complex reasoning.
needs_data_consult: true if answering well requires the user's specific product data, margins, sales numbers, campaign metrics, or budget math. Examples: "is my budget enough?", "which product should I advertise?", "generate hooks for my products", "how are my ads doing?", "what's my break-even?". false for pure education ("what is ROAS?"), general strategy, or greetings. When unsure, set false.
needs_help_response: true if the user is asking what Blot can do, how to use it, "help", "getting started", or similar onboarding questions.

discovery: ONLY populate when mode is "plan". Extract from the current message AND recent conversation:
- occasion: Why they want to run ads. "new product", "product launch", "sale", "clearance", "holiday", "Valentine's Day", "testing demand", "grow sales", "grand opening", etc. null if not mentioned.
- offer: Any specific promotion. "20% off", "free shipping", "buy one get one", "bundle deal", "$10 off", etc. null if not mentioned.
- has_deadline: true if they mention a deadline or time-sensitive event (holiday, "ends Friday", specific date). null if unclear.
- deadline: The actual date or event if mentioned ("February 14", "this weekend", "April 30"). null if not mentioned.
Set discovery to null when mode is not "plan".

new_campaign_intent: ONLY relevant when the context says a plan already exists in this conversation, or that a campaign is open on screen. Set true when the user wants to create a SEPARATE / NEW / ANOTHER campaign, or to advertise a DIFFERENT product, rather than work on that existing one. TRUE examples: "create another campaign plan", "let's start a new campaign", "create a campaign for @Product", "I want to advertise something else", "start fresh", "build a new plan for my other product", "set up a second campaign". FALSE examples (these work on the existing campaign, not start a new one): "change the budget to $300", "lower the daily budget", "edit the audience", "swap the creative", "fill in the rest", "finish this draft", "make it a 14-day run", any change to or question about that campaign. A campaign being open on screen does not make every message about it: the owner may have left it open and moved on. Set false when neither context applies, or when the user is editing or continuing the existing campaign. Default false.`;

const FALLBACK = {
  mode: MODES.CONVERSE,
  knowledge_topics: [],
  needs_extended_thinking: false,
  needs_data_consult: false,
  needs_help_response: false,
  new_campaign_intent: false,
  discovery: null,
};

/**
 * The classification for a message whose kind the sender already knows, so the
 * classifier's model call can be skipped. A tutorial card sends "Build a campaign
 * for @X" or "Generate an ad for @X" from a button that IS the intent, and the
 * call cost seconds before the first byte of the reply.
 *
 * Mirrors what the classifier answers for those words: a campaign is plan, a
 * creative is converse (see CLASSIFIER_PROMPT, "every request to MAKE A
 * CREATIVE"). Null for anything else, which falls through to the classifier.
 */
const MODE_FOR_INTENT = { campaign: MODES.PLAN, creative: MODES.CONVERSE };

export function classificationForIntent(intent) {
  const mode = MODE_FOR_INTENT[intent];
  return mode ? { ...FALLBACK, mode } : null;
}

/**
 * Classify user message into a mode with deterministic overrides.
 * @param {Object} params
 * @param {string} params.content - Current user message
 * @param {Array} [params.recentMessages] - Last 3-5 messages for context
 * @param {Object} [params.metadata] - Conversation metadata (active_plan_id, campaign_id)
 * @returns {Promise<{ mode: string, knowledge_topics: string[], needs_extended_thinking: boolean }>}
 */
export async function classifyMode({ content, recentMessages = [], metadata = {}, meter }) {
  // Deterministic override — campaign_id anchors the conversation to a live
  // campaign so the user is implicitly asking about it.
  if (metadata.campaign_id) {
    return { ...FALLBACK, mode: MODES.ANALYZE };
  }

  // Deterministic fast-path for trivially classifiable CONVERSE messages
  // Strict anchored regexes on short messages to avoid false positives
  const fastResult = tryFastConverse(content);
  if (fastResult) return fastResult;

  // A plan exists in this conversation when a plan was generated
  // (active_plan_id) OR an intake draft is in progress (has_plan_in_conversation,
  // passed by the route). Both unlock the new_campaign_intent discrimination.
  const hasActivePlan = !!metadata.active_plan_id;
  const hasPlanInConversation = hasActivePlan || !!metadata.has_plan_in_conversation;

  try {
    const recentContext = recentMessages.slice(-5).map(excerpt).join("\n");

    let contextHints = "";
    if (hasPlanInConversation) {
      contextHints =
        "[Context: A campaign plan already exists in this conversation. If the user wants to modify budget, objective, audience, creative, or any field of THAT plan, classify as 'plan' so the update tool can be used (and new_campaign_intent=false). If instead they want a separate/new/another campaign or a different product, set new_campaign_intent=true.]\n\n";
    }
    if (metadata.campaign_on_screen) {
      contextHints +=
        "[Context: The user has an existing campaign open on screen beside this chat. If they want to change, finish or ask about THAT campaign, new_campaign_intent=false. If they want a separate/new/another campaign, new_campaign_intent=true.]\n\n";
    }

    /**
     * ⚠️ FLASH LITE FIRST, NOT THE CHAIN'S HEAD. The `fast` chain leads with
     * o4-mini, which reasons before it answers, and this call blocks the first
     * byte of every turn it runs on. Measured 2026-10-09 on the real prompt, 20
     * messages weighted to the hard ones ("yes", "you pick", "do it" after a
     * question): o4-mini 19/20 at ~4s median, Flash Lite 20/20 at ~1.1s. The
     * rest of the chain still backs it up. Re-run that comparison before moving
     * this back to a reasoning model.
     */
    const { object } = await generateObjectWithFallback("fast", {
      schema: classificationSchema,
      system: CLASSIFIER_PROMPT,
      prompt: `${recentContext ? `Recent conversation:\n${recentContext}\n\n` : ""}${contextHints}User message: ${content}`,
      maxTokens: 256,
      meter, // COGS metering — this classifier fires on every chat turn
    }, "gemini-3.1-flash-lite");

    return object;
  } catch (err) {
    console.warn("[classifyMode] Classifier failed, using fallback:", err.message);
    return FALLBACK;
  }
}

/**
 * How much of one recent message the classifier gets to read.
 *
 * ⚠️ THE END OF AN ASSISTANT MESSAGE, NOT THE START, AND THE WHOLE CONTINUATION RULE
 * DEPENDS ON IT. Every message was cut to its first 200 characters. Blot's own
 * messages run 900 to 1,100, and it closes by asking for one thing — so the single
 * sentence a bare "yes" is answering was the sentence most reliably thrown away.
 *
 * Live 2026-09-11. The assistant asked "do you want me to try regenerating that one,
 * or should we move forward with the two shots I do have drafted?" at character 250
 * of 918. The owner typed "yes". What the classifier saw ended mid-word at "We have
 * a snag on Ad 1. The tool co", so it read down to the message before, whose own
 * first 200 characters were about campaign history, campaigns that were shut down,
 * and money spent — an almost word-perfect match for this file's own definition of
 * analyze. It answered analyze, and that one word cost $2.08 and 488 seconds.
 *
 * ⚠️ USER TURNS KEEP THE HEAD. They are short (this conversation's were "yes",
 * "first time", "Use Blot Ads Manager for this campaign") and when one is long the
 * ask is at the front. Only the assistant buries the question at the bottom.
 */
const USER_HEAD = 200;
const ASSISTANT_TAIL = 600;

function excerpt(m) {
  const text = m?.content || "";
  if (m?.role !== "assistant") return `${m?.role}: ${text.slice(0, USER_HEAD)}`;
  const tail = text.length > ASSISTANT_TAIL ? `…${text.slice(-ASSISTANT_TAIL)}` : text;
  return `${m?.role}: ${tail}`;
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
