/**
 * Unified Blot agent system prompt.
 *
 * Composition layers (top → bottom):
 *   1. [VOICE]        — how Blot talks (lib/ai/shared/voice.js)
 *   2. [TOOL POLICY]  — when and how to call tools, anti-narration rules
 *   3. [BEHAVIOR]     — clarify, stay in scope, human-in-the-loop
 *   4. TODAY line
 *   5. Conditional context blocks (only the ones that apply this turn):
 *        [ACTIVE PLAN]    when working_draft exists
 *        [CAMPAIGN CTX]   when campaign_id set or campaigns panel open
 *        [PAGE CONTEXT]   when other panels open
 *        [NOTIFICATION]   when entered via notification
 *        [BUSINESS]       brand kit summary
 *   6. Knowledge blocks — from classifier topics
 *
 * Goal: one prompt, one voice. Behavior shifts via what blocks are present,
 * not via switching to a different agent.
 *
 * Tool policy lives directly above behavior so the model reads "how to call
 * tools" before "how to converse" — bias toward action, not narration.
 */

import { BLOT_VOICE, BLOT_BEHAVIOR, BLOT_TOOL_POLICY, buildTodayLine } from "@/lib/ai/shared/voice";
import {
  renderActivePlanBlock,
  renderCampaignContextBlock,
  renderPageContextBlock,
  renderPageSwitchBlock,
  renderNotificationBlock,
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
  } = args;

  const parts = [BLOT_VOICE, "", BLOT_TOOL_POLICY, "", BLOT_BEHAVIOR, "", buildTodayLine()];

  const conditionals = [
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
