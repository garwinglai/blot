/**
 * Unified Blot agent system prompt.
 *
 * Composition layers (top → bottom):
 *   1. [VOICE]        — how Blot talks (lib/ai/shared/voice.js)
 *   2. [TOOL POLICY]  — when and how to call tools, anti-narration rules
 *   3. [BEHAVIOR]     — clarify, stay in scope, human-in-the-loop
 *   4. [FORMAT]       — universal response shape (prose by default, formatting when content has that shape)
 *   5. TODAY line
 *   6. Conditional context blocks (only the ones that apply this turn):
 *        [ACTIVE PLAN]    when working_draft exists
 *        [CAMPAIGN CTX]   when campaign_id set or campaigns panel open
 *        [PAGE CONTEXT]   when other panels open
 *        [NOTIFICATION]   when entered via notification
 *        [BUSINESS]       brand kit summary
 *   7. Knowledge blocks — from classifier topics
 *
 * Goal: one prompt, one voice, one format. Behavior shifts via what blocks
 * are present, not via switching to a different agent.
 *
 * Tool policy lives directly above behavior so the model reads "how to call
 * tools" before "how to converse" — bias toward action, not narration.
 * Format sits at the end of the static block so it's the last instruction
 * the model reads before the dynamic context — anchors the output shape.
 */

import {
  BLOT_VOICE,
  BLOT_BEHAVIOR,
  BLOT_TOOL_POLICY,
  BLOT_FORMAT,
  buildTodayLine,
} from "@/lib/ai/shared/voice";
import {
  renderActivePlanBlock,
  renderCampaignContextBlock,
  renderCreativePhaseBlock,
  renderPageContextBlock,
  renderPageSwitchBlock,
  renderNotificationBlock,
  renderMentionsBlock,
  renderNewCampaignGuardBlock,
} from "./contextBlocks";
import { renderNextTopicBlock } from "./intakeConversation/nextTopicBlocks";

/**
 * @param {Object} args
 * @param {Object} [args.workingDraft]       — from conversation.metadata.working_draft
 * @param {string} [args.campaignContext]    — pre-rendered campaign context summary
 * @param {string} [args.panel]              — open panel name (campaigns/products/etc)
 * @param {string} [args.panelExtras]        — extra one-liner for non-campaign panels
 * @param {Object} [args.pageSwitch]         — { prevLabel, nextLabel }
 * @param {Object} [args.notificationCtx]    — from conversation.metadata.notification_context
 * @param {string} [args.businessContext]    — pre-rendered brand kit context
 * @param {string} [args.knowledgeBlocks]    — concatenated knowledge blocks from classifier
 * @param {Object} [args.mentions]           — { products, assets, campaigns } resolved @-mentions
 * @returns {string}
 */
export function buildBlotPrompt(args = {}) {
  const {
    workingDraft = null,
    campaignContext = "",
    panel = null,
    panelExtras = "",
    pageSwitch = null,
    notificationCtx = null,
    businessContext = "",
    knowledgeBlocks = "",
    mentions = null,
    mentionHistory = null,
    mentionScope = null,
    // card_type of the intake card currently pending in the latest assistant
    // message, or null. Lets the LLM apply the "don't resurface pending card"
    // rule from the start of its turn instead of attempting request_intake_card
    // and getting rejected — and lets it write the right prose pointer on the
    // first try ("click Resume on the planning pill", not "in the card below").
    latestPendingIntakeCardType = null,
    // Strategist context + budget recommendation + next intake field for
    // mid-plan turns. Pre-computed by runBlot when working_draft has a
    // product. Drives the [NEXT TOPIC] block below — the same prompt block
    // intakeConversation uses, shared via ./intakeConversation/nextTopicBlocks.
    // When the LLM lands at an intake card on this turn, this block tells it
    // how to write the prose (sections + bullets + math + learning-phase
    // reasoning for budget; per-field guidance otherwise). Same source of
    // truth across all entry paths: button click, @-mention, free-form chat,
    // intake-submit gather. Stays absent on non-plan turns.
    intakeContextSnapshot = null,
    intakeBudgetRec = null,
    intakeNextField = null,
    // Creative-phase context, present when the campaign-pinned conversation
    // is in the chat-driven creative editor flow (plan approved but not
    // pushed). Drives the [CREATIVE PHASE] block which tells Blot to act as
    // a creative strategist + reminds it of the cohort-tool interaction
    // model. Block stays absent on pre-plan, intake, and post-push turns.
    creativePhase = null,
    // True when this conversation already has a plan (in progress OR saved).
    // Drives the [NEW CAMPAIGN GUARD] block — tells Blot to suggest a fresh
    // chat (via suggest_new_campaign) when the user pivots to a new campaign.
    hasPlanInConversation = false,
  } = args;

  const parts = [
    BLOT_VOICE,
    "",
    BLOT_TOOL_POLICY,
    "",
    BLOT_BEHAVIOR,
    "",
    BLOT_FORMAT,
    "",
    buildTodayLine(),
  ];

  // Prefer the richer mentionScope when caller provided it; legacy callers
  // (tests, older paths) still pass `mentionHistory` flags-only and the
  // render function falls through to the legacy branch.
  const conditionals = [
    renderMentionsBlock(mentions, mentionScope || mentionHistory),
    renderActivePlanBlock(workingDraft),
    renderNewCampaignGuardBlock(hasPlanInConversation),
    renderPendingIntakeCardBlock(latestPendingIntakeCardType, workingDraft),
    renderIntakeNextTopicBlock({ intakeNextField, workingDraft, intakeContextSnapshot, intakeBudgetRec }),
    renderCampaignContextBlock(campaignContext),
    renderCreativePhaseBlock(creativePhase || {}),
    panel && panel !== "campaigns" ? renderPageContextBlock(panel, panelExtras) : "",
    pageSwitch ? renderPageSwitchBlock(pageSwitch.prevLabel, pageSwitch.nextLabel) : "",
    renderNotificationBlock(notificationCtx),
    businessContext ? `\n\n[BUSINESS CONTEXT]\n${businessContext}` : "",
    knowledgeBlocks ? `\n\n${knowledgeBlocks}` : "",
  ].filter(Boolean);

  return parts.join("\n") + conditionals.join("");
}

/**
 * [NEXT TOPIC] — when working_draft is mid-plan, render the same per-field
 * guidance block intakeConversation/systemPrompt.js uses. Shared source of
 * truth lives in ./intakeConversation/nextTopicBlocks.js.
 *
 * The LLM reads this as guidance for when it surfaces request_intake_card
 * on this turn. It does NOT force surfacing — if the user asked an unrelated
 * question, the LLM can still answer it. But when the LLM does land at an
 * intake card, the prose it writes follows the structured-math mandate
 * (sections + bullets + learning-phase reasoning for budget) instead of the
 * looser request_intake_card chat_reasoning description that produced the
 * "sometimes prose, sometimes math" drift across entry paths.
 *
 * Returns "" on non-plan turns; runBlot only computes the inputs when
 * working_draft has a product picked, so the block stays absent on cold
 * turns and converse-mode questions.
 */
function renderIntakeNextTopicBlock({ intakeNextField, workingDraft, intakeContextSnapshot, intakeBudgetRec }) {
  if (!intakeNextField || !workingDraft) return "";
  const block = renderNextTopicBlock(intakeNextField, {
    workingDraft,
    contextSnapshot: intakeContextSnapshot,
    budgetRec: intakeBudgetRec,
    budgetStrategy: null,
  });
  return block ? `\n\n${block}` : "";
}

/**
 * [PENDING INTAKE CARD] — surfaces "an intake card is currently pending in
 * the latest assistant message" so the LLM can react correctly when the
 * user states a value mid-intake (e.g. asks "what budget should I run?"
 * after the budget card already surfaced, then types "$500/day" in chat).
 *
 * Without this block, the LLM doesn't know the card is already on screen
 * and tries to call request_intake_card again. The tool rejects the
 * duplicate (card_already_pending guard), but by then the LLM has already
 * written prose. This block lets it apply Rule 3 (skip the resurface) and
 * write the right pointer on the FIRST attempt.
 *
 * The block stays absent (returns "") when no card is pending, so prompts
 * aren't bloated on every turn.
 *
 * @param {string|null} pendingCardType — card_type of the latest unsubmitted card
 * @param {Object|null} workingDraft — for plain-language step labels
 */
function renderPendingIntakeCardBlock(pendingCardType, workingDraft) {
  if (!pendingCardType) return "";

  // Plain-language labels for the prose Blot should write. Matches what the
  // user sees in the planning pill so cross-references read naturally.
  const CARD_LABELS = {
    product_pick: "product",
    product_pricing: "product economics",
    budget_schedule: "budget",
    budget: "budget", // legacy alias
    schedule: "budget", // legacy alias
    meta_pixel: "pixel",
    geo: "geo",
    customer_list: "audience",
    sub_niche: "sub-niche",
    catalog: "catalog",
  };
  const label = CARD_LABELS[pendingCardType] || pendingCardType;

  // For free-form user signals that match this card (user states a budget /
  // geo / audience in chat), name the matching extract/update tool inline
  // so the LLM doesn't have to scroll back to the activePlan rules.
  const EXTRACT_TOOL = {
    budget_schedule: "extract_budget_intent",
    budget: "extract_budget_intent",
    schedule: "extract_budget_intent",
    geo: "update_geo",
    customer_list: "update_customer_list_choice",
    meta_pixel: "update_pixel_choice",
    product_pricing: "extract_product_pricing",
  };
  const extractTool = EXTRACT_TOOL[pendingCardType];

  const lines = [
    "",
    "",
    "[PENDING INTAKE CARD]",
    `The ${label} card is already pending in the latest assistant message and the user has not submitted it yet. It sits ABOVE this turn's prose in the chat scrollback (the card was attached to a prior assistant message; your reply now follows that message).`,
    "",
    "Rules for this turn:",
    "- DO NOT call request_intake_card for the same card_type. The server will reject as card_already_pending and the user sees nothing new.",
    extractTool
      ? `- If the user just stated a value for this field in chat (e.g. "$500/day", "let me target Texas", "use my customer list"): call ${extractTool} FIRST to persist what they said, then write prose pointing them at the existing card. The extract tool stores the value as a prefill so the card opens with their number when they tap Resume.`
      : "- If the user just stated a value for this field in chat: persist via the matching update tool, then write prose pointing them at the existing card.",
    `- Reference the existing card in prose: "click Resume on the planning pill to confirm in the ${label} card" is the canonical pointer. Use that or a close paraphrase. DO NOT say "in the card below" — the card is above.`,
    "- Acknowledge the user's stated value in plain language ('I noticed you want $500/day') before pointing them at the card. Don't claim it's locked in — only the card submit locks it in.",
  ];

  return lines.join("\n");
}
