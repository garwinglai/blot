/**
 * Blot AI tools for the home chat.
 * Thin composer: assembles performance and plan tools.
 *
 * NOTE: Campaign execution tools (proposalTools) have been removed.
 * Direct campaign creation/push is disabled until the full strategy pipeline
 * is wired end-to-end. All campaign work goes through intake → plan → approve.
 */

import { createAnalyzeAdPerformanceTool } from "@/lib/ai/agents/analyst/tools/analyzeAdPerformance";
import { createListCampaignsTool } from "@/lib/ai/agents/analyst/tools/listCampaigns";
import { createProposePlanDocumentTool } from "./proposePlanDocument";
import { createProposeCreativeBatchTool } from "./proposeCreativeBatch";
import { createSuggestNewCampaignTool } from "./suggestNewCampaign";

/**
 * Build Agent Blot's tools — performance + creative only.
 */
export function buildBlotTools(context = {}) {
  return {
    analyze_ad_performance: createAnalyzeAdPerformanceTool(),
    propose_creative_batch: createProposeCreativeBatchTool(context),
  };
}

/**
 * Build tools appropriate for a specific agent type.
 * @deprecated Replaced by buildToolsForMode() in ./buildToolsForMode.js. Kept
 * for any external consumers; production code uses the mode-based registry.
 */
export function buildAgentTools(agentType, context = {}) {
  if (agentType === "blottie" || !agentType) {
    return buildBlotTools(context);
  }

  if (agentType === "plan") {
    return {
      propose_plan_document: createProposePlanDocumentTool(context),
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
