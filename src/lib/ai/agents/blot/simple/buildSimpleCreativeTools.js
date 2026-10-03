/**
 * Tool set for the Simplified CREATIVE phase — the "bring the LLM back" path
 * applied to building the ads. Sibling of buildSimpleTools (planning).
 *
 * The gated trio (confirm_counts / propose_creative_plan / confirm_creative_plan)
 * is replaced by the IMAGE-FIRST curate flow: lock_creative_angles (seed the
 * boxes) → generate_creative (build one ad's image+copy, user clicks "Use this
 * creative") → generate_remaining_creatives (fill the rest in the approved
 * style). Everything else is reused verbatim from the existing creative phase —
 * the asset-upload prompt, image gen/edit, competitor research — plus propose_plan_edit so a count change loops back to
 * the plan (the budget→ad-count math lives there).
 *
 * Same ctx contract as buildBlotTools, gated on ctx.creativePhase &&
 * ctx.creativePhasePlanId by the caller (runBlot only builds these in the
 * creative phase).
 */

import { createAskRedrawOptionsTool } from "@/lib/ai/agents/blot/creativePhase/tools/askRedrawOptions";
import { createProposeAdRegenerationTool } from "@/lib/ai/agents/blot/creativePhase/tools/proposeAdRegeneration";
import { createRequestAssetUploadTool } from "@/lib/ai/agents/blot/creativePhase/tools/requestAssetUpload";
import { createConsultProductCatalogTool } from "@/lib/ai/agents/converse/tools/consultProductCatalog";
import { createConsultBrandContextTool } from "@/lib/ai/agents/converse/tools/consultBrandContext";
import { createResearchCompetitorAdsTool } from "@/lib/ai/agents/converse/tools/researchCompetitorAds";
import { webSearchTool } from "@/lib/ai/shared/webSearch";
import { buildImageTools } from "@/lib/ai/agents/blot/imageTools/buildImageTools";
import { createProposePlanEditTool } from "@/lib/ai/shared/proposePlanEdit";
import { createLockCreativeAnglesTool } from "./generateCreativeSet";
import { createGenerateCreativeTool } from "@/lib/ai/agents/blot/creativePhase/tools/generateCreative";
import { createGenerateRemainingCreativesTool } from "@/lib/ai/agents/blot/creativePhase/tools/generateRemainingCreatives";
import { createAddAdTool } from "@/lib/ai/agents/blot/creativePhase/tools/addAd";
import { createBuildAdFromIdeaTool } from "@/lib/ai/agents/blot/creativePhase/tools/buildAdFromIdea";

export function buildSimpleCreativeTools(ctx = {}) {
  // Real work — research competitor ads for direction, web search, image gen/edit.
  const images = buildImageTools(ctx);

  // ONE door for changing an existing ad. There used to be four
  // (regenerate_single_ad, apply_field_revision, propose_field_revision), two of
  // which wrote straight to the draft with no approval card — so which tool the
  // model happened to pick decided whether the user got a say. Consent can't
  // depend on that. Every copy/image change now produces a proposal the user
  // approves; the writing happens on the card.
  const perAd = {
    // The picker that comes BEFORE the redraw. Clicking Regenerate isn't a
    // brief, so the user chooses what happens to the ad's words instead of
    // finding out afterwards.
    ask_redraw_options: createAskRedrawOptionsTool(ctx),
    propose_ad_regeneration: createProposeAdRegenerationTool(ctx),
    request_asset_upload: createRequestAssetUploadTool(ctx),
  };

  // A count change is a PLAN change (budget→ad-count math lives in the plan), so
  // surface plan-edit here to loop back when the user wants more/fewer ads.
  const planEdit =
    ctx.plan && ctx.planId ? { propose_plan_edit: createProposePlanEditTool(ctx) } : {};

  return {
    ...images,
    ...perAd,
    ...planEdit,
    research_competitor_ads: createResearchCompetitorAdsTool(ctx),
    web_search: webSearchTool,
    consult_product_catalog: createConsultProductCatalogTool(ctx),
    consult_brand_context: createConsultBrandContextTool(ctx),
    // Image-first creative phase: lock angles (seed boxes) → curate one at a
    // time (generate_creative, user clicks "Use this creative") → fill the rest
    // (generate_remaining_creatives).
    lock_creative_angles: createLockCreativeAnglesTool(ctx),
    generate_creative: createGenerateCreativeTool(ctx),
    generate_remaining_creatives: createGenerateRemainingCreativesTool(ctx),
    // "Add one more ad" from chat — appends an empty box and moves the plan's
    // ad count with it (same path as the Ads page's "Add ad" button). Consent
    // first: the count was sized off the budget, so Blot gives its read before
    // calling it. See the ADDING AN AD beat in the creative prompt.
    add_ad: createAddAdTool(ctx),
    // An ad with no idea yet (added after the lock) is built from the idea the owner picks
    // from propose_ad_ideas.
    build_ad_from_idea: createBuildAdFromIdeaTool(ctx),
  };
}
