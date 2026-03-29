/**
 * Blot AI tools for the home chat.
 * Thin composer: assembles proposal, performance, and plan tools.
 *
 * Campaign creation requires a plan document (Plan Agent) before execution.
 * Agent Blot handles: performance analysis and Meta proposals.
 */

import { proposalTools } from "./proposalTools";
import { createAnalyzeAdPerformanceTool } from "./analyzeAdPerformance";
import { createListCampaignsTool } from "./listCampaigns";
import { createProposePlanDocumentTool } from "./proposePlanDocument";
import { createUpdatePlanDocumentTool } from "./updatePlanDocument";
import { createProposeCreativeBatchTool } from "./proposeCreativeBatch";
import { createSuggestNewCampaignTool } from "./suggestNewCampaign";
export { buildPendingActionFromToolCall } from "./buildPendingAction";

/**
 * Build Agent Blot's tools — execution tools only (no intake funnel).
 * Campaign creation goes through Plan Agent first.
 */
export function buildBlotTools(context = {}) {
  return {
    ...proposalTools,
    analyze_ad_performance: createAnalyzeAdPerformanceTool(),
    propose_creative_batch: createProposeCreativeBatchTool(context),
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
      suggest_new_campaign: createSuggestNewCampaignTool(),
    };
  }

  if (agentType === "analyst") {
    return {
      list_campaigns: createListCampaignsTool(),
      analyze_ad_performance: createAnalyzeAdPerformanceTool(),
    };
  }

  return {};
}
