/**
 * change_campaign: every change to a live campaign, each one an approval card the owner says yes to
 * (step 3, one tool for eight). Registered only with a campaign open.
 */
import { mergeTool } from "./mergeTool";
import { createPauseEntityTool } from "@/lib/ai/agents/analyst/tools/pauseEntity";
import { createResumeEntityTool } from "@/lib/ai/agents/analyst/tools/resumeEntity";
import { createArchiveEntityTool } from "@/lib/ai/agents/analyst/tools/archiveEntity";
import { createScaleBudgetTool } from "@/lib/ai/agents/analyst/tools/scaleBudget";
import { createRecommendRevertScaleTool } from "@/lib/ai/agents/analyst/tools/recommendRevertScale";
import { createEditAdSetTool } from "@/lib/ai/agents/analyst/tools/editAdSet";
import { createDuplicateCampaignTool } from "@/lib/ai/agents/analyst/tools/duplicateCampaign";
import { createSetAccountSpendCapTool } from "@/lib/ai/agents/analyst/tools/setAccountSpendCap";

export function createChangeCampaignTool(ctx = {}) {
  return mergeTool({
    description:
      "Propose a change to the live campaign. Each call puts up an approval card with its warnings (learning resets, large changes, cooldowns) and nothing reaches Meta until the owner approves, so never say it is done. Ids come from the campaign context. "
      + "pause: pause a campaign, ad set or ad (resume_after_days when they give a window). "
      + "resume: switch one back on. archive: remove one for good; prefer pause for a temporary stop. "
      + "scale: change a daily or lifetime budget (pass current_budget_cents from the context). "
      + "revert_scale: undo a recent budget change whose cost per result got worse. "
      + "edit_ad_set: placements, audience (ages, gender, Advantage+) or geo; this restarts learning. "
      + "duplicate: copy a campaign as a paused draft, with a proposed name and any creative direction in reason. "
      + "spend_cap: raise or remove the ad account's spending limit, which lets every campaign on the account spend.",
    actions: {
      pause: { tool: createPauseEntityTool(ctx) },
      resume: { tool: createResumeEntityTool(ctx) },
      archive: { tool: createArchiveEntityTool(ctx) },
      scale: { tool: createScaleBudgetTool(ctx) },
      revert_scale: { tool: createRecommendRevertScaleTool(ctx) },
      edit_ad_set: { tool: createEditAdSetTool(ctx) },
      duplicate: { tool: createDuplicateCampaignTool(ctx) },
      spend_cap: { tool: createSetAccountSpendCapTool(ctx) },
    },
  });
}
