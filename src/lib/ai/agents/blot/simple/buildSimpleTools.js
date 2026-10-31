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
 *
 * ⚠️ NO CAMPAIGN STEPS (step 4, 2026-10-31). A campaign being set up adds campaign_setup and
 * build_campaign; Blot decides what to ask and when, and the build refuses until what it needs is
 * settled. `ctx.building` is the one flag: a campaign was asked for and no plan exists yet.
 *
 * ⚠️ ONE TOOL SET FOR EVERY TURN (step 5, 2026-10-31). An ad open in the editor used to get its own
 * builder (buildSimpleCreativeTools, deleted); now a draft in scope adds redo_ad, and nothing else differs.
 */
import { createCritiqueCreativeTool } from "./critiqueCreative";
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
import { createCampaignSetupTool } from "../tools/campaignSetup";
import { createBuildCampaignMergedTool } from "../tools/buildCampaignMerged";
import { createRedoAdTool } from "../tools/redoAd";

const any = (flags) => Object.values(flags).some(Boolean);

export function buildSimpleTools(ctx = {}) {
  const building = Boolean(ctx.building);
  const plan = Boolean((ctx.plan && ctx.planId) || ctx.creativePhasePlanId);
  // A Blot draft open on a campaign-pinned chat is a draft, not a live campaign (turnShape.js).
  const live = ctx.situation ? ctx.situation === "live" : Boolean(ctx.hasCampaignContext);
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
    ...(plan && !live && { redo_ad: createRedoAdTool(ctx) }),
    // Always: its start action is how a campaign begins, and facts given after the build re-price it.
    campaign_setup: createCampaignSetupTool(ctx),
    ...(building && { build_campaign: createBuildCampaignMergedTool(ctx) }),
  };
}
