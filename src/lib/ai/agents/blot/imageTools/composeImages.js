/**
 * compose_images tool — combine two attached images into one: place the subject
 * (a product, object, or person) from one image into the background/scene from
 * another, fitting it in structurally (scale, perspective, lighting, shadows).
 *
 * e.g. "put this product in this background", "place the bottle on this table".
 *
 * Image-to-image with TWO references: both the subject and the background are
 * real pixels the user gave us, so neither is invented — nano-banana keeps both
 * and integrates the subject into the scene. Differs from generate_ad, which
 * builds the scene from TEXT (one reference image); use generate_ad when there
 * is no background image to place the product into.
 *
 * Order matters: the model reads the images as an ordered array, so we always
 * pass [subject, background] and buildCompositionInstruction refers to them by
 * position.
 */

import { tool } from "ai";
import { z } from "zod";
import { editImage as runEditImage } from "@/services/fal";
import { buildCompositionInstruction } from "@/lib/ads/creative/buildCompositionInstruction";
import { meterFor } from "@/lib/billing/credits";
import { emitGeneratedImage } from "./emitGeneratedImage";
import { startImageProgress, clearImageProgress, SAVE_TO_LIBRARY_STEP } from "./imageProgress";

export function createComposeImagesTool(context) {
  return tool({
    description:
      "Combine two attached images into one: place the subject (product, object, " +
      "or person) from one image into the background/scene from another, fitting " +
      "it in naturally (scale, perspective, lighting, shadows). Use when the user " +
      "gives a subject image AND a separate background image and wants them " +
      "merged, e.g. 'put this product in this background', 'place the bottle on " +
      "this table'. Pass the subject image's URL and the background image's URL. " +
      "For building an ad around a product with a generated scene (no background " +
      "image), use generate_ad instead.",
    inputSchema: z.object({
      subject_image_url: z.string().url().describe(
        "URL of the image whose subject (product/object/person) is placed into the scene.",
      ),
      background_image_url: z.string().url().describe(
        "URL of the image to use as the background/scene the subject is placed into.",
      ),
      prompt: z.string().optional().describe(
        "Optional placement direction in the user's terms (e.g. 'on the table, " +
        "centered'). Leave empty to let the model place the subject naturally.",
      ),
      headline: z.string().optional().describe(
        "Optional SHORT text to render in the image (e.g. '50% OFF'). Keep it brief.",
      ),
    }),
    execute: async ({ subject_image_url, background_image_url, prompt, headline }) => {
      const progress = startImageProgress(context, ["Combining your images", SAVE_TO_LIBRARY_STEP]);
      try {
        const instruction = buildCompositionInstruction({ prompt, headline });
        const result = await runEditImage({
          imageUrls: [subject_image_url, background_image_url],
          instruction,
          model: context?.imageModel,
          meter: meterFor(context, "image"),
        });
        if (!result.ok) {
          progress.clear();
          return JSON.stringify({ error: result.error, suggestion: result.suggestion });
        }
        progress.advance(1);
        const entry = await emitGeneratedImage({
          ctx: context,
          sourceUrl: result.url,
          derivationType: "composed",
          prompt: prompt || null,
          sourceImageUrl: subject_image_url, // inherit the subject creative's ad box
          // Save on creation so build_campaign can bind this exact image by
          // asset id — a chat-only entry has no id and is silently dropped
          // at build, which is what produced a second, different ad image.
          autoSaveToLibrary: true,
        });
        progress.finish();
        return JSON.stringify({ generated_images: [entry] });
      } catch (err) {
        clearImageProgress(context);
        return JSON.stringify({
          error: "Couldn't combine those images.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
