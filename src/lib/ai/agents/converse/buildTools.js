/**
 * Build tools for CONVERSE mode.
 * Replaces the converse branch of the old buildToolsForMode.
 */

import { createProposePlanEditTool } from "@/lib/ai/shared/proposePlanEdit";
import { createConsultProductCatalogTool } from "./tools/consultProductCatalog";
import { createConsultBudgetAssessmentTool } from "./tools/consultBudgetAssessment";
import { createConsultCampaignSummaryTool } from "./tools/consultCampaignSummary";
import { createConsultBrandContextTool } from "./tools/consultBrandContext";
import { createProposeCampaignStartTool } from "./tools/proposeCampaignStart";
import { createResearchCompetitorAdsTool } from "./tools/researchCompetitorAds";
// Campaign action + picker tools live with the analyst agent; converse still
// invokes them when a campaign is in context (open panel) so imperative
// "pause this" messages don't dead-end.
import { createPauseEntityTool } from "@/lib/ai/agents/analyst/tools/pauseEntity";
import { createResumeEntityTool } from "@/lib/ai/agents/analyst/tools/resumeEntity";
import { createScaleBudgetTool } from "@/lib/ai/agents/analyst/tools/scaleBudget";
import { createDuplicateCampaignTool } from "@/lib/ai/agents/analyst/tools/duplicateCampaign";
import { createRecommendRevertScaleTool } from "@/lib/ai/agents/analyst/tools/recommendRevertScale";
import { createArchiveEntityTool } from "@/lib/ai/agents/analyst/tools/archiveEntity";
import { createAskCampaignForActionTool } from "@/lib/ai/agents/analyst/tools/askCampaignForAction";

export function buildConverseTools(context = {}) {
  const planEditTool = context.plan && context.planId
    ? { propose_plan_edit: createProposePlanEditTool(context) }
    : {};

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

  const campaignPickerTool = !context.hasCampaignContext
    ? { ask_campaign_for_action: createAskCampaignForActionTool(context) }
    : {};

  // Phase 4E: campaign action tools are ALSO available in converse mode
  // when a campaign is open. The AI picks between consult_* (educational
  // questions) and campaign action tools (pause/resume/scale/duplicate)
  // based on user intent, rather than being forced into analyze mode
  // for every message while a campaign panel is open.
  return {
    consult_product_catalog: createConsultProductCatalogTool(context),
    consult_budget_assessment: createConsultBudgetAssessmentTool(context),
    consult_brand_context: createConsultBrandContextTool(context),
    research_competitor_ads: createResearchCompetitorAdsTool(),
    propose_campaign_start: createProposeCampaignStartTool(),
    ...(context.metaAccessToken && {
      consult_campaign_summary: createConsultCampaignSummaryTool(context),
    }),
    ...planEditTool,
    ...campaignActionTools,
    ...campaignPickerTool,
  };
}
