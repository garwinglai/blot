/**
 * Image Studio tools — chat-driven image edit + ad generation.
 *
 *   edit_image        modify an attached image (remove/recolor/bg-swap + short text)
 *   remove_background  clean cutout (birefnet)
 *   generate_ad        build an advertising image around a product. Uses the
 *                      product photo as the locked reference when there is one,
 *                      and writes the whole scene from the brief when there
 *                      isn't — same art director, same angle, either way.
 *   compose_images     place a subject from one image into a background image
 *   replicate_ad       recreate a reference ad's style with the user's own elements
 *   upscale_image      resolution boost (clarity-upscaler)
 *   generate_reel      animate a product image into a short vertical clip
 *                      (image-to-video) — gated behind REEL_GENERATION_ENABLED
 *                      while output quality is being validated.
 *
 * ONE ad tool, not one per situation. An earlier pass split productless
 * generation into separate tools (a deterministic template renderer, a
 * manufacture-a-product-photo step, a page screenshotter). That put the FORMAT
 * in front of the user as a choice when the only thing they asked for was an ad,
 * and it bypassed the angle work that makes an ad worth running. Whether a
 * product photo exists is an implementation detail of the same job.
 *
 * Always registered. The LLM only calls these when the user has an image +
 * a relevant request; a missing FAL key surfaces as a clean tool error.
 */

import { createEditImageTool } from "./editImage";
import { createRemoveBackgroundTool } from "./removeBackground";
import { createGenerateAdTool } from "./generateAd";
import { createProposeAdIdeasTool } from "./proposeAdIdeas";
import { createComposeImagesTool } from "./composeImages";
import { createReplicateAdTool } from "./replicateAd";
import { createUpscaleImageTool } from "./upscaleImage";
import { createGenerateReelTool } from "./generateReel";

export function buildImageTools(context = {}) {
  return {
    edit_image: createEditImageTool(context),
    remove_background: createRemoveBackgroundTool(context),
    propose_ad_ideas: createProposeAdIdeasTool(context),
    generate_ad: createGenerateAdTool(context),
    compose_images: createComposeImagesTool(context),
    replicate_ad: createReplicateAdTool(context),
    upscale_image: createUpscaleImageTool(context),
    // Reel generation is expensive + slow; keep it off until we've validated
    // the output. Flip REEL_GENERATION_ENABLED=true to test it.
    ...(process.env.REEL_GENERATION_ENABLED === "true"
      ? { generate_reel: createGenerateReelTool(context) }
      : {}),
  };
}
