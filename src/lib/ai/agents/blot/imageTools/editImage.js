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
import { renderCreative } from "@/lib/ads/creative/renderCreative";
import { buildEditInstruction } from "@/lib/ads/creative/buildEditInstruction";
import { SAVE_IMAGE_STEP } from "./imageProgress";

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
      /**
       * ⚠️ DELIBERATELY NOT GATED, unlike generate_ad, replicate_ad and compose.
       * Those three MAKE an ad and were found ungated on 2026-08-16; this one
       * changes an image the owner already has.
       *
       * The gate reroll only helps when the defect came from this render. Here it
       * usually did not: garbled lettering in the corner of the source survives the
       * edit, trips the check, and buys a second image that cannot fix a defect it
       * did not create. The owner also asked for one specific change, and silently
       * rolling again returns a different edit than the one they looked at.
       *
       * Revisit if edits start introducing defects of their own — the measurement
       * to make is what share of edit-time defects are absent from the source.
       */
      const result = await renderCreative({
        intent: "edit",
        approvedPrompt: buildEditInstruction(instruction),
        imageUrls: [image_url],
        model: context?.imageModel,
        ctx: context,
        progressLabels: ["Making your edit", SAVE_IMAGE_STEP],
        errorCopy: { error: "Couldn't edit that image." },
        destination: {
          kind: "chat",
          derivationType: "edited",
          prompt: instruction,
          sourceImageUrl: image_url, // inherit the edited creative's ad box
        },
      });
      if (!result.ok) {
        return JSON.stringify({ error: result.error, suggestion: result.suggestion });
      }
      return JSON.stringify({ generated_images: [result.entry] });
    },
  });
}
