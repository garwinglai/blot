/**
 * Build tools for a given mode — replaces buildAgentTools(agentType).
 * Same tool imports, keyed off mode instead of agent.
 */

import { proposalTools } from "./proposalTools";
import { createAnalyzeAdPerformanceTool } from "./analyzeAdPerformance";
import { createListCampaignsTool } from "./listCampaigns";
import { createProposePlanDocumentTool } from "./proposePlanDocument";
import { createUpdatePlanDocumentTool } from "./updatePlanDocument";
import { createSuggestNewCampaignTool } from "./suggestNewCampaign";

/**
 * @param {string} mode - "plan" | "analyze" | "execute" | "converse"
 * @param {Object} [context] - Tool context (brandKit, supabase, userId, etc.)
 * @returns {Object} Tool definitions for the mode
 */
export function buildToolsForMode(mode, context = {}) {
  switch (mode) {
    case "plan":
      return {
        propose_plan_document: createProposePlanDocumentTool(context),
        update_plan_document: createUpdatePlanDocumentTool(context),
        suggest_new_campaign: createSuggestNewCampaignTool(),
      };

    case "analyze":
      return {
        list_campaigns: createListCampaignsTool(),
        analyze_ad_performance: createAnalyzeAdPerformanceTool(),
      };

    case "execute":
      return {
        ...proposalTools,
        analyze_ad_performance: createAnalyzeAdPerformanceTool(),
      };

    case "converse":
    default:
      return {};
  }
}
