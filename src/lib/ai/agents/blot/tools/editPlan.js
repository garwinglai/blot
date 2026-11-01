/**
 * edit_plan: every change to a campaign plan that is open, before or after launch (step 3, one tool
 * for six). Registered only with a plan in scope.
 */
import { mergeTool } from "./mergeTool";
import { createProposePlanEditTool } from "@/lib/ai/shared/proposePlanEdit";
import { createReevaluatePlanTool } from "@/lib/ai/agents/blot/simple/reevaluatePlan";
import { createReviseGoalTool } from "@/lib/ai/agents/blot/simple/reviseGoal";
import { createFillCampaignDraftTool } from "@/lib/ai/agents/blot/simple/fillCampaignDraft";
import { createSettlePlanItemTool } from "@/lib/ai/agents/blot/simple/settlePlanItem";
import { createAddAdTool } from "@/lib/ai/agents/blot/creativePhase/tools/addAd";

export function createEditPlanTool(ctx = {}) {
  const manual = ctx.plan?.source === "manual" && ctx.planStatus !== "pushed";
  return mergeTool({
    description:
      "Change the open campaign plan. "
      + "propose: any change to budget, duration, objective, audience, angles or targets, bundled into one call; it puts up a card and nothing changes until they apply it. "
      + "Adding an ad set is bigger: weigh it, settle its targeting and its ads with the owner first, then propose add_ad_set with a non-empty ads list (and a budget bump if a set would fall below the learning floor). "
      + "recheck: after the owner edits the plan by hand, re-run the strategy against it and lead with whether it is still sound; ground every number on current_plan. "
      + "goal: a new goal cost per result (a card), or reprice: true when what a result is worth changed. "
      + "fill: write settings straight into a draft the owner is building by hand, no card; ask first for anything you cannot infer. "
      + "settle: mark one of the plan's open items handled, with how you verified it. "
      + "add_ad: add one empty ad to an ad set, only after you weighed the budget split out loud and they said yes; then talk angles and build it with make_ads.",
    actions: {
      propose: { tool: createProposePlanEditTool(ctx) },
      recheck: { tool: createReevaluatePlanTool(ctx) },
      goal: { tool: createReviseGoalTool(ctx) },
      fill: { tool: createFillCampaignDraftTool(ctx), ...(!(manual) && { why: "Only for a draft the owner is filling in by hand. Use propose." }) },
      settle: { tool: createSettlePlanItemTool(ctx) },
      add_ad: { tool: createAddAdTool(ctx) },
    },
  });
}
