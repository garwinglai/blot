/**
 * editImage tool — modify an existing image the user dropped into chat.
 *
 * Use for: remove/change an object, swap or recolor the background, relight,
 * or add SHORT in-image text ("50% OFF"). NOT for cutting out the background
 * (use remove_background — cheaper/cleaner) and NOT for building an ad around a
 * product (that's generate_ad, Phase 2).
 *
 * The LLM passes the dropped image's URL (from the attached-image annotation)
 * and writes a faithful, literal instruction. buildEditInstruction wraps it so
 * the model changes ONLY what was asked and leaves the rest of the image intact.
 */

import { tool } from "ai";
import { z } from "zod";
import { editImage as runEditImage } from "@/services/fal";
import { buildEditInstruction } from "@/lib/ads/creative/buildEditInstruction";
import { emitGeneratedImage } from "./emitGeneratedImage";
import { meterFor } from "@/lib/billing/credits";
import { startImageProgress, clearImageProgress, SAVE_TO_LIBRARY_STEP } from "./imageProgress";

export function createEditImageTool(context) {
  return tool({
    description:
      "Edit an existing image the user attached: remove or change an object, " +
      "swap or recolor the background, relight, or add short text. Pass the " +
      "attached image's URL and a literal instruction of the single change to " +
      "make. Quote any in-image text exactly, e.g. add the text \"50% OFF\". " +
      "Do not use this to cut out a background (use remove_background).",
    inputSchema: z.object({
      image_url: z.string().url().describe("URL of the attached image to edit."),
      instruction: z.string().min(1).describe(
        "The single, literal change to make. Do not invent scenes or props. " +
        "Quote in-image text verbatim.",
      ),
    }),
    execute: async ({ image_url, instruction }) => {
      const progress = startImageProgress(context, ["Making your edit", SAVE_TO_LIBRARY_STEP]);
      try {
        const result = await runEditImage({
          imageUrls: [image_url],
          instruction: buildEditInstruction(instruction),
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
          derivationType: "edited",
          prompt: instruction,
          sourceImageUrl: image_url, // inherit the edited creative's ad box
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
          error: "Couldn't edit that image.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
