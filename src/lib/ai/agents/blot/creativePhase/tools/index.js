/**
 * buildCreativePhaseTools — Blot's tool surface for the creative phase.
 *
 * Model: chat is advisor + generator (these tools); form is editor (direct
 * PATCH /api/cohort-drafts/...). Gated on ctx.creativePhase &&
 * ctx.creativePhasePlanId.
 *
 * ctx fields tools rely on:
 *   - supabase, userId         — required for any DB-touching tool
 *   - emitSSE                  — optional, for generation progress
 *   - activeAdIndex            — optional, the ad the user is focused on
 *                                in the staged view (from pageContext);
 *                                used as the default for per-ad tools
 *   - creativePhasePlanId      — plan in scope
 */

import { createConfirmCountsTool } from "./confirmCounts";
import { createProposeCreativePlanTool } from "./proposeCreativePlan";
import { createReviseCreativePlanStructureTool } from "./reviseCreativePlanStructure";
import { createConfirmCreativePlanTool } from "./confirmCreativePlan";
import { createGenerateCreativeBatchTool } from "./generateCreativeBatch";
import { createRegenerateSingleAdTool } from "./regenerateSingleAd";
import { createProposeFieldRevisionTool } from "./proposeFieldRevision";
import { createApplyFieldRevisionTool } from "./applyFieldRevision";
import { createRequestAssetUploadTool } from "./requestAssetUpload";
import { createGenerateCreativeTool } from "./generateCreative";
import { createGenerateRemainingCreativesTool } from "./generateRemainingCreatives";
import { createAddAdsTool } from "./addAds";

export function buildCreativePhaseTools(ctx) {
  if (!ctx?.creativePhase || !ctx?.creativePhasePlanId) {
    console.log("[creativePhase:tools] not registered (no creative phase context)", {
      has_creative_phase: !!ctx?.creativePhase,
      has_plan_id: !!ctx?.creativePhasePlanId,
    });
    return {};
  }
  console.log("[creativePhase:tools] registered 12 tools", {
    plan_id: ctx.creativePhasePlanId,
    active_ad_index: ctx.activeAdIndex ?? null,
  });
  return {
    confirm_counts: createConfirmCountsTool(ctx),
    propose_creative_plan: createProposeCreativePlanTool(ctx),
    revise_creative_plan_structure: createReviseCreativePlanStructureTool(ctx),
    confirm_creative_plan: createConfirmCreativePlanTool(ctx),
    generate_creative: createGenerateCreativeTool(ctx),
    generate_remaining_creatives: createGenerateRemainingCreativesTool(ctx),
    generate_creative_batch: createGenerateCreativeBatchTool(ctx),
    regenerate_single_ad: createRegenerateSingleAdTool(ctx),
    propose_field_revision: createProposeFieldRevisionTool(ctx),
    apply_field_revision: createApplyFieldRevisionTool(ctx),
    request_asset_upload: createRequestAssetUploadTool(ctx),
    add_ads: createAddAdsTool(ctx),
  };
}
