/**
 * The chat tool set: read, research, money math, save what the owner says, make and change ads,
 * edit the plan, and propose changes to a live campaign behind approval cards. The campaign steps
 * add their own tools; see STEP_TOOLS.
 *
 * ⚠️ AT MOST 18 TOOLS ON ANY TURN (step 3 of the one-agent simplification, 2026-10-31). This set was
 * up to 56, many overlapping: eight math tools beside a budget tool that already returned their
 * numbers, four page tools on one scraper, nine live-campaign actions making the same card, five ad
 * makers on one writer. Each tool here is one job with an `action` enum, and the old tools still do
 * the work underneath (tools/mergeTool.js), so a merge changes names and descriptions, not behavior.
 */
import { createBuildCampaignTool } from "./buildCampaign";
import { createProposeStrategyTool } from "./proposeStrategy";
import { createChooseCampaignAnglesTool } from "./chooseCampaignAngles";
import { createCritiqueCreativeTool } from "./critiqueCreative";
import { PHASES, inCampaignFlow } from "@/lib/ads/campaignFlow/phase";
import { createReadBusinessTool } from "../tools/readBusiness";
import { createBudgetTool } from "../tools/budget";
import { createReadCampaignTool } from "../tools/readCampaign";
import { createPageTool } from "../tools/page";
import { createResearchTool } from "../tools/research";
import { createSaveFactTool } from "../tools/saveFact";
import { createMakeAdsMergedTool } from "../tools/makeAdsMerged";
import { createEditImageMergedTool } from "../tools/editImage";
import { createEditPlanTool } from "../tools/editPlan";
import { createChangeCampaignTool } from "../tools/changeCampaign";
import { createAddAdToCampaignTool } from "../tools/addAdToCampaign";
import { createMetaSetupTool, metaSetupAvailability } from "../tools/metaSetup";
import { createShowCardTool } from "../tools/showCard";
import { createResolveItemTool, resolvableItems } from "../tools/resolveItem";

const any = (flags) => Object.values(flags).some(Boolean);

export function buildSimpleTools(ctx = {}) {
  const building = inCampaignFlow(ctx.campaignPhase);
  const plan = Boolean(ctx.plan && ctx.planId);
  const live = Boolean(ctx.hasCampaignContext);
  return {
    read_business: createReadBusinessTool(ctx),
    // While a campaign is being set up its research has priced it, and these tools price from whatever
    // cost the model hands them (measured 2026-10-02: a $30 guess on a product priced at $49).
    ...(!building && { budget: createBudgetTool(ctx) }),
    read_campaign: createReadCampaignTool(ctx),
    page: createPageTool(ctx),
    research: createResearchTool(ctx),
    save_fact: createSaveFactTool(ctx),
    critique_creative: createCritiqueCreativeTool(ctx),
    make_ads: createMakeAdsMergedTool(ctx),
    edit_image: createEditImageMergedTool(ctx),
    show_card: createShowCardTool(ctx),
    ...(plan && { edit_plan: createEditPlanTool(ctx) }),
    ...(live && { change_campaign: createChangeCampaignTool(ctx), add_ad_to_campaign: createAddAdToCampaignTool(ctx) }),
    ...(any(metaSetupAvailability(ctx)) && { meta_setup: createMetaSetupTool(ctx) }),
    ...(any(resolvableItems(ctx)) && { resolve_item: createResolveItemTool(ctx) }),
    ...campaignTools(ctx),
  };
}

/**
 * ⚠️ ONE TABLE, NAME AND FACTORY TOGETHER: two lists that must agree are one list waiting to be wrong
 * (live 2026-09-21, a step's tool deleted but its name kept, every turn on that step crashed).
 * A step with no tools is absent here. The build step holds both its tools: Blot writes the
 * strategy and builds it back to back (owner call 2026-09-18). No choice step holds build_campaign.
 * Step 4 retires this table along with the step machine.
 */
const STEP_TOOLS = {
  [PHASES.ANGLE_PICK]: { choose_campaign_angles: createChooseCampaignAnglesTool },
  [PHASES.BUILD]: { propose_strategy: createProposeStrategyTool, build_campaign: createBuildCampaignTool },
};

function campaignTools(ctx) {
  const factories = STEP_TOOLS[ctx.campaignPhase] || {};
  return Object.fromEntries(Object.entries(factories).map(([name, make]) => [name, make(ctx)]));
}
