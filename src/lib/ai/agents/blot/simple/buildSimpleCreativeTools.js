/**
 * Tool set for the Simplified CREATIVE phase — the "bring the LLM back" path
 * applied to building the ads. Sibling of buildSimpleTools (planning).
 *
 * The gated trio (confirm_counts / propose_creative_plan / confirm_creative_plan)
 * is replaced by ONE output: generate_creatives. Everything else is reused
 * verbatim from the existing creative phase — the per-ad refinement tools, the
 * asset-upload prompt, image gen/edit, competitor research — plus propose_plan_edit
 * so a count change loops back to the plan (the budget→ad-count math lives there).
 *
 * Same ctx contract as buildBlotTools, gated on ctx.creativePhase &&
 * ctx.creativePhasePlanId by the caller (runBlot only builds these in the
 * creative phase).
 */

import { createRegenerateSingleAdTool } from "@/lib/ai/agents/blot/creativePhase/tools/regenerateSingleAd";
import { createProposeFieldRevisionTool } from "@/lib/ai/agents/blot/creativePhase/tools/proposeFieldRevision";
import { createApplyFieldRevisionTool } from "@/lib/ai/agents/blot/creativePhase/tools/applyFieldRevision";
import { createRequestAssetUploadTool } from "@/lib/ai/agents/blot/creativePhase/tools/requestAssetUpload";
import { createResearchCompetitorAdsTool } from "@/lib/ai/agents/converse/tools/researchCompetitorAds";
import { createConsultProductCatalogTool } from "@/lib/ai/agents/converse/tools/consultProductCatalog";
import { createConsultBrandContextTool } from "@/lib/ai/agents/converse/tools/consultBrandContext";
import { webSearchTool } from "@/lib/ai/shared/webSearch";
import { buildImageTools } from "@/lib/ai/agents/blot/imageTools/buildImageTools";
import { createProposePlanEditTool } from "@/lib/ai/shared/proposePlanEdit";
import { createSimpleGenerateCreativesTool } from "./generateCreativeSet";

export function buildSimpleCreativeTools(ctx = {}) {
  // Real work — research competitor ads for direction, web search, image gen/edit.
  const images = buildImageTools(ctx);

  // Per-ad refinement (Phase 4) — reused as-is. They resolve plan_id + default
  // ad_index from ctx, so they need no creative-phase-specific wiring here.
  const perAd = {
    regenerate_single_ad: createRegenerateSingleAdTool(ctx),
    propose_field_revision: createProposeFieldRevisionTool(ctx),
    apply_field_revision: createApplyFieldRevisionTool(ctx),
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
    research_competitor_ads: createResearchCompetitorAdsTool(),
    web_search: webSearchTool,
    consult_product_catalog: createConsultProductCatalogTool(ctx),
    consult_brand_context: createConsultBrandContextTool(ctx),
    // The single creative-phase output — seeds + generates the ads.
    generate_creatives: createSimpleGenerateCreativesTool(ctx),
  };
}
