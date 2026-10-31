/**
 * Tool set for the Simplified CREATIVE phase — the "bring the LLM back" path
 * applied to building the ads. Sibling of buildSimpleTools (planning).
 *
 * IMAGE-FIRST: lock_creative_angles seeds the boxes, then make_ads builds every open ad (draft_rest)
 * or one (draft_ad), and redo_ad changes one already built behind an approval card. edit_plan loops a
 * count change back to the plan, where the budget-to-ad-count math lives. The merged tools are the
 * same ones plain chat gets (step 3, 2026-10-31), so the creative phase is 8 tools, not 17.
 *
 * Same ctx contract as buildBlotTools, gated on ctx.creativePhase &&
 * ctx.creativePhasePlanId by the caller (runBlot only builds these in the
 * creative phase).
 */

import { createLockCreativeAnglesTool } from "./generateCreativeSet";
import { createMakeAdsMergedTool } from "../tools/makeAdsMerged";
import { createEditImageMergedTool } from "../tools/editImage";
import { createRedoAdTool } from "../tools/redoAd";
import { createShowCardTool } from "../tools/showCard";
import { createEditPlanTool } from "../tools/editPlan";
import { createResearchTool } from "../tools/research";
import { createReadBusinessTool } from "../tools/readBusiness";

export function buildSimpleCreativeTools(ctx = {}) {
  return {
    read_business: createReadBusinessTool(ctx),
    research: createResearchTool(ctx),
    make_ads: createMakeAdsMergedTool(ctx),
    // ONE door for changing an existing ad: every copy or picture change is a proposal the owner approves.
    redo_ad: createRedoAdTool(ctx),
    edit_image: createEditImageMergedTool(ctx),
    show_card: createShowCardTool(ctx),
    ...((ctx.plan && ctx.planId) || ctx.creativePhasePlanId ? { edit_plan: createEditPlanTool(ctx) } : {}),
    // Seeds the boxes from the angles agreed in chat; step 4 folds it into the campaign tools.
    lock_creative_angles: createLockCreativeAnglesTool(ctx),
  };
}
