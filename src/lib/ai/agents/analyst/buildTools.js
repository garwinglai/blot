/**
 * Build tools for the ANALYZE (and legacy EXECUTE) modes.
 * Replaces the analyze/execute branches of the old buildToolsForMode.
 */

import { createProposePlanEditTool } from "@/lib/ai/shared/proposePlanEdit";
import { createAnalyzeAdPerformanceTool } from "./tools/analyzeAdPerformance";
import { createRunCampaignReportTool } from "./tools/runCampaignReport";
import { createListCampaignsTool } from "./tools/listCampaigns";
import { createPauseEntityTool } from "./tools/pauseEntity";
import { createResumeEntityTool } from "./tools/resumeEntity";
import { createScaleBudgetTool } from "./tools/scaleBudget";
import { createDuplicateCampaignTool } from "./tools/duplicateCampaign";
import { createRecommendRevertScaleTool } from "./tools/recommendRevertScale";
import { createArchiveEntityTool } from "./tools/archiveEntity";
import { createEditAdSetTool } from "./tools/editAdSet";
import { createProposeCreativeTool } from "./tools/proposeCreative";
import { createViewRunningCreativeTool } from "./tools/viewRunningCreative";
import { createSetAccountSpendCapTool } from "./tools/setAccountSpendCap";
import { createGetAccountSpendStatusTool } from "./tools/getAccountSpendStatus";
import { createAskCampaignForActionTool } from "./tools/askCampaignForAction";
import { createInspectLandingPageTool } from "./tools/inspectLandingPage";
import { createReportPageFindingsTool } from "@/lib/ai/agents/shared/tools/reportPageFindings";
import { createRecordAnalysisOutcomeTool } from "./tools/recordAnalysisOutcome";
import { createMarkNotificationDoneTool } from "./tools/markNotificationDone";

/**
 * @param {"analyze"|"execute"} mode
 * @param {Object} context
 */
export function buildAnalystTools(mode, context = {}) {
  // propose_plan_edit is registered universally whenever a plan is open in the
  // side panel — regardless of which mode the classifier picked.
  const planEditTool = context.plan && context.planId
    ? { propose_plan_edit: createProposePlanEditTool(context) }
    : {};

  // Phase 4E: campaign action tools. Gated on hasCampaignContext — user must
  // be viewing a specific campaign for these to surface.
  const campaignActionTools = context.hasCampaignContext
    ? {
      pause_entity: createPauseEntityTool(context),
      resume_entity: createResumeEntityTool(context),
      scale_budget: createScaleBudgetTool(context),
      edit_ad_set: createEditAdSetTool(context),
      propose_creative: createProposeCreativeTool(context),
      // Read-only: LOOK at the ads already running, so a refresh is proposed against
      // what the audience has actually seen rather than against ad names and CTR.
      view_running_creative: createViewRunningCreativeTool(context),
      duplicate_campaign: createDuplicateCampaignTool(context),
      recommend_revert_scale: createRecommendRevertScaleTool(context),
      archive_entity: createArchiveEntityTool(context),
      set_account_spend_cap: createSetAccountSpendCapTool(context),
      // Read-only: open + see an ad's landing page (page text + full-page screenshot) so Blot can
      // diagnose a landing/cart leak from the actual page, not just the URL. No approval card.
      inspect_landing_page: createInspectLandingPageTool(context),
      // Pin what that read found onto the page itself, so the owner sees the spot instead of
      // hunting for it. Optional — skipping it just means the card carries no marks.
      report_page_findings: createReportPageFindingsTool(context),
      // Record what the owner did / answered for a ledger item (a check, a question, a manual
      // task) so it greens out on the report and feeds the next analysis. Captures durable facts.
      record_analysis_outcome: createRecordAnalysisOutcomeTool(context),
    }
    : {};

  // Phase 4I.4: mutually exclusive with campaignActionTools. When no campaign
  // is in context, register the picker instead.
  const campaignPickerTool = !context.hasCampaignContext
    ? { ask_campaign_for_action: createAskCampaignForActionTool(context) }
    : {};

  // Account-level read — available whenever Meta is connected. The account spend cap lives in
  // Meta's billing system, not the injected campaign context, so chat needs to pull it on demand.
  const accountTools = context.metaAccessToken && context.adAccountId
    ? { get_account_spend_status: createGetAccountSpendStatusTool(context) }
    : {};

  // Opened from a notification → let Blot clear it once the issue is resolved (the
  // same "Mark as done" the user can click). Available in both campaign and plain
  // notification chats, so it rides alongside every return branch below.
  const notificationTools = context.conversation?.metadata?.notification_context?.notification_id
    ? { mark_notification_done: createMarkNotificationDoneTool(context) }
    : {};

  if (mode === "execute") {
    if (context.hasCampaignContext) {
      return { ...planEditTool, ...campaignActionTools, ...accountTools, ...notificationTools };
    }
    return {
      analyze_ad_performance: createAnalyzeAdPerformanceTool(),
      ...planEditTool,
      ...accountTools,
      ...notificationTools,
    };
  }

  // analyze mode
  // When campaign context is already injected into the system prompt (via
  // assembleCampaignContext), the AI has all campaign/ad set/ad data, so we skip the
  // data-reading tools. We deliberately do NOT register run_campaign_report here: the owner
  // is already viewing this report, so a re-read should update it IN PLACE via the panel's
  // Reanalyze control, not spawn a fresh report + link card in chat. Blot records new info
  // (record_analysis_outcome) and points the owner to Reanalyze — see CAMPAIGN_ANALYST_DISCIPLINE.
  if (context.hasCampaignContext) {
    return { ...planEditTool, ...campaignActionTools, ...notificationTools };
  }
  return {
    list_campaigns: createListCampaignsTool(context),
    // The analysis path — runs the full report (campaign-level lifetime, all ad
    // statuses, works for ended campaigns) and persists it. Replaces the old
    // analyze_ad_performance tool, which queried level=ad and returned no data
    // for ended campaigns whose ads are archived/deleted.
    run_campaign_report: createRunCampaignReportTool({ timeZone: context.timeZone }),
    ...planEditTool,
    ...campaignPickerTool,
    ...accountTools,
    ...notificationTools,
  };
}
