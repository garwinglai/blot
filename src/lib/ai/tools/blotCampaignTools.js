/**
 * Blot AI tools for the home chat.
 * Thin composer: assembles proposal, image-request, direct-edit, and performance tools.
 *
 * @see proposalTools — Meta campaign proposals
 * @see proposeImageRequest — HITL ad creative approval
 * @see executeDirectImageEdit — Simple image edits
 * @see analyzeAdPerformance — Meta insights
 */

import { proposalTools } from "./proposalTools";
import { createAskAudienceTypeTool } from "./askAudienceType";
import { createAskBudgetConfirmTool } from "./askBudgetConfirm";
import { createSetBudgetClarificationTool } from "./setBudgetClarification";
import { createAskProductImagesTool } from "./askProductImages";
import { createProposeImageRequestTool } from "./proposeImageRequest";
import { createProposeCampaignDraftTool } from "./proposeCampaignDraft";
import { createProposeCreativeBatchTool } from "./proposeCreativeBatch";
import { createExecuteDirectImageEditTool } from "./executeDirectImageEdit";
import { createAnalyzeAdPerformanceTool } from "./analyzeAdPerformance";
export { buildPendingActionFromToolCall } from "./buildPendingAction";

/**
 * Build the full tools object for the home chat.
 * @param {string|null} userAspectRatio
 * @param {string|null} userLayoutId
 * @param {Object|null} brandKit
 * @param {Object|null} businessProfile - Phase A business profile (hasProductImages, nicheCategory, etc.)
 * @param {Object|null} supabase
 * @param {string|null} userId
 * @param {Function|null} emitSSE
 * @param {string|null} conversationId
 * @param {string[]} requestImageUrls
 * @param {string|null} userMessage - Raw user message (for parsing layout/aspect tokens)
 * @param {boolean} suppressBudgetConfirm - Remove ask_budget_confirm tool this turn
 */
export function buildBlotTools(
  userAspectRatio = null,
  userLayoutId = null,
  brandKit = null,
  businessProfile = null,
  supabase = null,
  userId = null,
  emitSSE = null,
  conversationId = null,
  requestImageUrls = [],
  userMessage = null,
  suppressBudgetConfirm = false
) {
  const context = {
    userAspectRatio,
    userLayoutId,
    brandKit,
    businessProfile,
    supabase,
    userId,
    emitSSE,
    conversationId,
    requestImageUrls: requestImageUrls || [],
    userMessage: userMessage || null,
  };

  const tools = {
    ...proposalTools,
    ask_audience_type: createAskAudienceTypeTool(),
    ...(!suppressBudgetConfirm && { ask_budget_confirm: createAskBudgetConfirmTool() }),
    set_budget_clarification: createSetBudgetClarificationTool(),
    ask_product_images: createAskProductImagesTool(),
    propose_campaign_draft: createProposeCampaignDraftTool(context),
    propose_creative_batch: createProposeCreativeBatchTool(context),
    propose_image_request: createProposeImageRequestTool(context),
    execute_direct_image_edit: createExecuteDirectImageEditTool(context.requestImageUrls),
    analyze_ad_performance: createAnalyzeAdPerformanceTool(supabase, userId),
  };

  return tools;
}

/** Backward-compat: default tools with auto settings */
export const blotCampaignTools = buildBlotTools(null);
