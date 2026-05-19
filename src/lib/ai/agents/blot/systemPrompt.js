/**
 * Unified Blot agent system prompt.
 *
 * Composition layers (top → bottom):
 *   1. [VOICE]        — how Blot talks (lib/ai/shared/voice.js)
 *   2. [TOOL POLICY]  — when and how to call tools, anti-narration rules
 *   3. [BEHAVIOR]     — clarify, stay in scope, human-in-the-loop
 *   4. [FORMAT]       — universal response shape (prose-default, no headings)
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
  renderPageContextBlock,
  renderPageSwitchBlock,
  renderNotificationBlock,
  renderMentionsBlock,
} from "./contextBlocks";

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

  const conditionals = [
    renderMentionsBlock(mentions, mentionHistory),
    renderActivePlanBlock(workingDraft),
    renderCampaignContextBlock(campaignContext),
    panel && panel !== "campaigns" ? renderPageContextBlock(panel, panelExtras) : "",
    pageSwitch ? renderPageSwitchBlock(pageSwitch.prevLabel, pageSwitch.nextLabel) : "",
    renderNotificationBlock(notificationCtx),
    businessContext ? `\n\n[BUSINESS CONTEXT]\n${businessContext}` : "",
    knowledgeBlocks ? `\n\n${knowledgeBlocks}` : "",
  ].filter(Boolean);

  return parts.join("\n") + conditionals.join("");
}
