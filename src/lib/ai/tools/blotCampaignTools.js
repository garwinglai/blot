/**
 * Blot AI tools for the home chat.
 * Thin composer: assembles proposal, image-request, direct-edit, and performance tools.
 *
 * Campaign creation requires a plan document (Plan Agent) before execution.
 * Agent Blot handles: image tools, creative batch, performance analysis, and Meta proposals.
 */

import { proposalTools } from "./proposalTools";
import { createProposeImageRequestTool } from "./proposeImageRequest";
import { createProposeCreativeBatchTool } from "./proposeCreativeBatch";
import { createExecuteDirectImageEditTool } from "./executeDirectImageEdit";
import { createAnalyzeAdPerformanceTool } from "./analyzeAdPerformance";
import { createProposePlanDocumentTool } from "./proposePlanDocument";
import { createUpdatePlanDocumentTool } from "./updatePlanDocument";
export { buildPendingActionFromToolCall } from "./buildPendingAction";

/**
 * Build Agent Blot's tools — execution tools only (no intake funnel).
 * Campaign creation goes through Plan Agent first.
 */
export function buildBlotTools(context = {}) {
  return {
    ...proposalTools,
    propose_creative_batch: createProposeCreativeBatchTool(context),
    propose_image_request: createProposeImageRequestTool(context),
    execute_direct_image_edit: createExecuteDirectImageEditTool({
      requestImageUrls: context.requestImageUrls || [],
      brandKit: context.brandKit,
      emitSSE: context.emitSSE,
      lastEditedImageUrl: context.lastEditedImageUrl || null,
    }),
    analyze_ad_performance: createAnalyzeAdPerformanceTool(context.supabase, context.userId),
  };
}

/**
 * Build tools appropriate for a specific agent type.
 * - blottie: execution tools (images, creative batch, Meta proposals, performance)
 * - plan: propose_plan_document + update_plan_document
 * - analyst: analyze_ad_performance only
 */
export function buildAgentTools(agentType, context = {}) {
  if (agentType === "blottie" || !agentType) {
    return buildBlotTools(context);
  }

  if (agentType === "plan") {
    return {
      propose_plan_document: createProposePlanDocumentTool(context),
      update_plan_document: createUpdatePlanDocumentTool(context),
    };
  }

  if (agentType === "analyst") {
    return {
      analyze_ad_performance: createAnalyzeAdPerformanceTool(context.supabase, context.userId),
    };
  }

  return {};
}
