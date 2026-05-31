/**
 * Image Studio tools — chat-driven image edit + (Phase 2) ad generation.
 *
 * Gated behind the IMAGE_STUDIO_ENABLED env flag so the whole surface reverts
 * with one variable (see BLOT-IMAGE-STUDIO-BUILD.md, senior-engineer mode).
 * When off, returns {} and the LLM never sees these tools.
 *
 * Phase 1: editImage + removeBackground. upscaleImage + generateAd land next.
 */

import { createEditImageTool } from "./editImage";
import { createRemoveBackgroundTool } from "./removeBackground";
import { createGenerateAdTool } from "./generateAd";
import { createUpscaleImageTool } from "./upscaleImage";

export function imageStudioEnabled() {
  return process.env.IMAGE_STUDIO_ENABLED === "true";
}

export function buildImageTools(context = {}) {
  if (!imageStudioEnabled()) return {};
  return {
    edit_image: createEditImageTool(context),
    remove_background: createRemoveBackgroundTool(context),
    generate_ad: createGenerateAdTool(context),
    upscale_image: createUpscaleImageTool(context),
  };
}
