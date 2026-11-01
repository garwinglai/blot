/**
 * edit_image: change an image the owner has (step 3, one tool for four).
 *
 * ⚠️ HELD WHILE A CAMPAIGN IS BUILT, BY ACTION (holdStudioToolsDuringBuild.js). An edited or combined
 * picture made in chat is bound to no ad, so on a build turn those two say where the change goes
 * instead. Removing a background or upscaling makes no ad, so they always run.
 */
import { mergeTool } from "./mergeTool";
import { createEditImageTool } from "@/lib/ai/agents/blot/imageTools/editImage";
import { createComposeImagesTool } from "@/lib/ai/agents/blot/imageTools/composeImages";
import { createRemoveBackgroundTool } from "@/lib/ai/agents/blot/imageTools/removeBackground";
import { createUpscaleImageTool } from "@/lib/ai/agents/blot/imageTools/upscaleImage";
import { isCampaignBuildTurn, HELD_DURING_BUILD } from "@/lib/ai/agents/blot/imageTools/holdStudioToolsDuringBuild";

export function createEditImageMergedTool(ctx = {}) {
  const held = isCampaignBuildTurn(ctx);
  return mergeTool({
    description:
      "Change an image the owner attached. "
      + "edit: one literal change (remove or recolor an object, swap the background, relight, add short text quoted exactly). "
      + "compose: put the subject from one image into the background of another, fitted naturally. "
      + "remove_background: a clean cutout. upscale: higher resolution for a final image. "
      + "To make a new ad, use make_ads.",
    actions: {
      edit: { tool: createEditImageTool(ctx), ...((held) && { why: HELD_DURING_BUILD }) },
      compose: { tool: createComposeImagesTool(ctx), ...((held) && { why: HELD_DURING_BUILD }) },
      remove_background: { tool: createRemoveBackgroundTool(ctx) },
      upscale: { tool: createUpscaleImageTool(ctx) },
    },
  });
}
