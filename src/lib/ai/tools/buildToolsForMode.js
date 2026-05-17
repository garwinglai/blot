/**
 * Build tools for a given mode — replaces buildAgentTools(agentType).
 * Same tool imports, keyed off mode instead of agent.
 */

import { createAnalyzeAdPerformanceTool } from "@/lib/ai/agents/analyst/tools/analyzeAdPerformance";
import { createListCampaignsTool } from "@/lib/ai/agents/analyst/tools/listCampaigns";
import { createProposePlanDocumentTool } from "./proposePlanDocument";
import { createProposePlanEditTool } from "@/lib/ai/shared/proposePlanEdit";
import { createSuggestNewCampaignTool } from "./suggestNewCampaign";
import { createConsultProductCatalogTool } from "@/lib/ai/agents/converse/tools/consultProductCatalog";
import { createConsultBudgetAssessmentTool } from "@/lib/ai/agents/converse/tools/consultBudgetAssessment";
import { createConsultCampaignSummaryTool } from "@/lib/ai/agents/converse/tools/consultCampaignSummary";
import { createConsultBrandContextTool } from "@/lib/ai/agents/converse/tools/consultBrandContext";
// Phase 4E: campaign action tools (pause/resume/scale/duplicate/revert/archive)
import { createPauseEntityTool } from "@/lib/ai/agents/analyst/tools/pauseEntity";
import { createResumeEntityTool } from "@/lib/ai/agents/analyst/tools/resumeEntity";
import { createScaleBudgetTool } from "@/lib/ai/agents/analyst/tools/scaleBudget";
import { createDuplicateCampaignTool } from "@/lib/ai/agents/analyst/tools/duplicateCampaign";
import { createRecommendRevertScaleTool } from "@/lib/ai/agents/analyst/tools/recommendRevertScale";
import { createArchiveEntityTool } from "@/lib/ai/agents/analyst/tools/archiveEntity";
// Phase 4I.4: campaign picker for when the user asks for an action without
// a campaign in context.
import { createAskCampaignForActionTool } from "@/lib/ai/agents/analyst/tools/askCampaignForAction";
/**
 * @param {string} mode - "plan" | "analyze" | "execute" | "converse"
 * @param {Object} [context] - Tool context (brandKit, supabase, userId, etc.)
 * @returns {Object} Tool definitions for the mode
 */
export function buildToolsForMode(mode, context = {}) {
  // propose_plan_edit is registered universally whenever a plan is open in the
  // side panel — regardless of which mode the classifier picked. The classifier
  // often routes imperative messages like "change the budget to $10k" to execute
  // mode, but the user's intent is clearly an edit, not a brand-new campaign.
  // Making the tool universally available means the AI always has the right
  // surface to call the moment a plan is in context.
  const planEditTool = context.plan && context.planId
    ? { propose_plan_edit: createProposePlanEditTool(context) }
    : {};

  // Phase 4E: campaign action tools. Gated on hasCampaignContext — user must
  // be viewing a specific campaign for these to surface. Per the no-hard-blocks
  // rule, every "guardrail" (learning phase, >20% change, cooldown) renders
  // as a warning on the ApprovalCard. The Approve button stays live.
  const campaignActionTools = context.hasCampaignContext
    ? {
      pause_entity: createPauseEntityTool(context),
      resume_entity: createResumeEntityTool(context),
      scale_budget: createScaleBudgetTool(context),
      duplicate_campaign: createDuplicateCampaignTool(context),
      recommend_revert_scale: createRecommendRevertScaleTool(context),
      archive_entity: createArchiveEntityTool(context),
    }
    : {};

  // Phase 4I.4: mutually exclusive with campaignActionTools. When no campaign
  // is in context, register the picker instead so "pause my campaign" doesn't
  // dead-end — it surfaces a CampaignSelectionChoice card, and the next turn
  // (with the selected campaign now in context) runs the real action tool.
  const campaignPickerTool = !context.hasCampaignContext
    ? { ask_campaign_for_action: createAskCampaignForActionTool(context) }
    : {};

  switch (mode) {
    case "plan": {
      // propose_plan_document and propose_plan_edit are mutually exclusive:
      // _document is for first-time creation, _edit is for changes to an
      // existing plan. propose_plan_document errors when called on an existing
      // draft, so the AI is forced down the right path.
      //
      // Phase 4E: when a campaign panel is open, the classifier routinely sends
      // imperative messages like "duplicate this" or "resume TOF" to plan mode
      // (since "duplicate" = creating something new). Register campaign action
      // tools here too so those messages don't dead-end with "I don't have the
      // ability". Each tool still self-guards via hasCampaignContext internally.
      return {
        propose_plan_document: createProposePlanDocumentTool(context),
        suggest_new_campaign: createSuggestNewCampaignTool(),
        consult_brand_context: createConsultBrandContextTool(context),
        ...planEditTool,
        ...campaignActionTools,
        ...campaignPickerTool,
      };
    }

    case "analyze":
      // When campaign context is already injected into the system prompt
      // (via assembleCampaignContext), the AI has all campaign/ad set/ad data.
      // Skip data-reading tools to prevent redundant fetches and conflicting results.
      if (context.hasCampaignContext) {
        return { ...planEditTool, ...campaignActionTools };
      }
      return {
        list_campaigns: createListCampaignsTool(),
        analyze_ad_performance: createAnalyzeAdPerformanceTool(),
        ...planEditTool,
        ...campaignPickerTool,
      };

    // Execute mode — campaign creation/push tools are disabled (will be rebuilt
    // later with the full strategy pipeline). With campaign context, Phase 4E
    // campaign action tools surface here too so imperative "scale to $30/day"
    // messages route correctly.
    case "execute":
      if (context.hasCampaignContext) {
        return { ...planEditTool, ...campaignActionTools };
      }
      return {
        analyze_ad_performance: createAnalyzeAdPerformanceTool(),
        ...planEditTool,
      };

    case "converse": {
      // Phase 4E: campaign action tools are ALSO available in converse mode
      // when a campaign is open. The AI picks between consult_* (educational
      // questions) and campaign action tools (pause/resume/scale/duplicate)
      // based on user intent, rather than being forced into analyze mode
      // for every message while a campaign panel is open.
      return {
        consult_product_catalog: createConsultProductCatalogTool(context),
        consult_budget_assessment: createConsultBudgetAssessmentTool(context),
        consult_brand_context: createConsultBrandContextTool(context),
        ...(context.metaAccessToken && {
          consult_campaign_summary: createConsultCampaignSummaryTool(context),
        }),
        ...planEditTool,
        ...campaignActionTools,
        ...campaignPickerTool,
      };
    }
    default:
      return {};
  }
}
