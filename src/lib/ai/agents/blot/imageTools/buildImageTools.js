/**
 * Image Studio tools — chat-driven image edit + ad generation.
 *
 *   edit_image        modify an attached image (remove/recolor/bg-swap + short text)
 *   remove_background  clean cutout (birefnet)
 *   generate_ad        place one or more products into a generated scene
 *   compose_images     place a subject from one image into a background image
 *   upscale_image      resolution boost (clarity-upscaler)
 *
 * Always registered. The LLM only calls these when the user has an image +
 * a relevant request; a missing FAL key surfaces as a clean tool error.
 */

import { createEditImageTool } from "./editImage";
import { createRemoveBackgroundTool } from "./removeBackground";
import { createGenerateAdTool } from "./generateAd";
import { createComposeImagesTool } from "./composeImages";
import { createUpscaleImageTool } from "./upscaleImage";

export function buildImageTools(context = {}) {
  return {
    edit_image: createEditImageTool(context),
    remove_background: createRemoveBackgroundTool(context),
    generate_ad: createGenerateAdTool(context),
    compose_images: createComposeImagesTool(context),
    upscale_image: createUpscaleImageTool(context),
  };
}
