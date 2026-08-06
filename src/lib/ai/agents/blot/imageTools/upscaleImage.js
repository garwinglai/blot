/**
 * upscale_image tool — boost the resolution / sharpness of an attached or
 * previously generated image (final polish before use). Pass the image URL.
 */

import { tool } from "ai";
import { z } from "zod";
import { upscaleImage as runUpscaleImage } from "@/services/fal";
import { emitGeneratedImage } from "./emitGeneratedImage";
import { meterFor } from "@/lib/billing/credits";
import { startImageProgress, clearImageProgress, SAVE_IMAGE_STEP } from "./imageProgress";

export function createUpscaleImageTool(context) {
  return tool({
    description:
      "Increase the resolution and sharpness of an image (final polish). Use " +
      "for 'upscale this' / 'make it higher resolution'. Pass the image's URL.",
    inputSchema: z.object({
      image_url: z.string().url().describe("URL of the image to upscale."),
    }),
    execute: async ({ image_url }) => {
      const progress = startImageProgress(context, ["Upscaling your image", SAVE_IMAGE_STEP]);
      try {
        const result = await runUpscaleImage({ imageUrl: image_url, meter: meterFor(context, "image") });
        if (!result.ok) {
          progress.clear();
          return JSON.stringify({ error: result.error, suggestion: result.suggestion });
        }
        progress.advance(1);
        const entry = await emitGeneratedImage({
          ctx: context,
          sourceUrl: result.url,
          derivationType: "upscaled",
          sourceImageUrl: image_url, // inherit the source creative's ad box
        });
        progress.finish();
        return JSON.stringify({ generated_images: [entry] });
      } catch (err) {
        clearImageProgress(context);
        return JSON.stringify({
          error: "Couldn't upscale that image.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
