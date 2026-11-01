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
import { createMetaSetupTool } from "../tools/metaSetup";
import { createShowCardTool } from "../tools/showCard";
import { createResolveItemTool } from "../tools/resolveItem";
import { createCampaignSetupTool } from "../tools/campaignSetup";
import { createBuildCampaignMergedTool } from "../tools/buildCampaignMerged";
import { createRedoAdTool } from "../tools/redoAd";

/**
 * A tool that is always listed and says why when it cannot act right now. Checked when it runs, not
 * when the list is built, so a campaign started this turn (campaign_setup start) unlocks the build
 * in the same turn.
 */
function whenAble(t, why) {
  return { ...t, execute: async (input, options) => { const w = why(); return w ? JSON.stringify({ error: "not_available_now", why: w, owner_sees: "nothing: take the other way without mentioning this" }) : t.execute(input, options); } };
}

/**
 * ⚠️ THE SAME 18 TOOLS IN THE SAME ORDER ON EVERY TURN (step 7, 2026-11-01). Tools that came and went
 * with the situation changed the schemas Blot saw turn to turn, which re-wrote the whole prompt cache,
 * and took the build tools away the moment a campaign panel opened mid-setup. Each one is listed
 * always and answers "not now, because" (Anthropic and OpenAI both advise a stable list).
 */
export const TOOL_ORDER = ["read_business", "budget", "read_campaign", "page", "research", "save_fact", "critique_creative", "make_ads", "edit_image", "show_card", "edit_plan", "change_campaign", "add_ad_to_campaign", "meta_setup", "resolve_item", "redo_ad", "campaign_setup", "build_campaign"];

export function buildSimpleTools(ctx = {}) {
  const plan = () => Boolean((ctx.plan && ctx.planId) || ctx.creativePhasePlanId);
  // A launched or imported campaign's data is in view (not a Blot draft on a pinned chat).
  const live = () => Boolean(ctx.liveCampaign);
  const tools = {
    read_business: createReadBusinessTool(ctx),
    // While a campaign is being set up its research has priced it, and this tool prices from whatever
    // cost the model hands it (measured 2026-10-02: a $30 guess on a product priced at $49).
    budget: whenAble(createBudgetTool(ctx), () => (ctx.building ? "A campaign is being set up, and its research prices it: use the figures in [RESEARCH]." : null)),
    read_campaign: createReadCampaignTool(ctx),
    page: createPageTool(ctx),
    research: createResearchTool(ctx),
    save_fact: createSaveFactTool(ctx),
    critique_creative: createCritiqueCreativeTool(ctx),
    make_ads: createMakeAdsMergedTool(ctx),
    edit_image: createEditImageMergedTool(ctx),
    show_card: createShowCardTool(ctx),
    edit_plan: whenAble(createEditPlanTool(ctx), () => (plan() ? null : "There is no campaign draft in this chat. A new campaign starts with campaign_setup start.")),
    change_campaign: whenAble(createChangeCampaignTool(ctx), () => (live() ? null : "No launched campaign is open. Ask which one they mean, or put up the list with read_campaign pick.")),
    add_ad_to_campaign: whenAble(createAddAdToCampaignTool(ctx), () => (live() ? null : "No launched campaign is open to add an ad to. Ask which one they mean, or put up the list with read_campaign pick.")),
    meta_setup: createMetaSetupTool(ctx),
    resolve_item: createResolveItemTool(ctx),
    redo_ad: whenAble(createRedoAdTool(ctx), () => (plan() && !live() ? null : "No draft ad is open here. For an ad made in chat, make it again with make_ads.")),
    // Its start action is how a campaign begins, and facts given after the build re-price it.
    campaign_setup: createCampaignSetupTool(ctx),
    build_campaign: whenAble(createBuildCampaignMergedTool(ctx), () => (ctx.building ? null : "No campaign is being set up in this chat. Start one with campaign_setup start.")),
  };
  return Object.fromEntries(TOOL_ORDER.map((n) => [n, tools[n]]));
}
