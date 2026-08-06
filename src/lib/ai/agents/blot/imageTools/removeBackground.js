/**
 * remove_background tool — cut out the background of an attached image.
 *
 * Uses BiRefNet (deterministic, cheap) rather than the edit model — a clean
 * transparent cutout, no instruction needed. The underlying service returns
 * null on failure (its load-bearing contract for prepareImages); this tool maps
 * that null to a clear { error } for the chat surface.
 */

import { tool } from "ai";
import { z } from "zod";
import { removeBackground as runRemoveBackground } from "@/services/fal";
import { emitGeneratedImage } from "./emitGeneratedImage";
import { meterFor } from "@/lib/billing/credits";
import { startImageProgress, clearImageProgress, SAVE_IMAGE_STEP } from "./imageProgress";

export function createRemoveBackgroundTool(context) {
  return tool({
    description:
      "Remove the background from an attached image, leaving a transparent " +
      "cutout of the subject. Use this for 'remove the background' / 'cut out " +
      "the product'. Pass the attached image's URL.",
    inputSchema: z.object({
      image_url: z.string().url().describe("URL of the attached image to cut out."),
    }),
    execute: async ({ image_url }) => {
      const progress = startImageProgress(context, ["Cutting out the subject", SAVE_IMAGE_STEP]);
      try {
        const url = await runRemoveBackground(image_url, { meter: meterFor(context, "image") });
        if (!url) {
          progress.clear();
          return JSON.stringify({
            error: "Couldn't remove the background.",
            suggestion: "Try again, or use a clearer image of the subject.",
          });
        }
        progress.advance(1);
        const entry = await emitGeneratedImage({
          ctx: context,
          sourceUrl: url,
          derivationType: "bg_removed",
          sourceImageUrl: image_url, // inherit the source creative's ad box
        });
        progress.finish();
        return JSON.stringify({ generated_images: [entry] });
      } catch (err) {
        clearImageProgress(context);
        return JSON.stringify({
          error: "Couldn't remove the background.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
