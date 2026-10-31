/**
 * edit_image with action compose tool — combine two attached images into one: place the subject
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
import { renderCreative } from "@/lib/ads/creative/renderCreative";
import { renderCreativeChecked } from "@/lib/ai/agents/blot/creativePhase/generation/renderCreativeChecked";
import { buildCompositionInstruction } from "@/lib/ads/creative/buildCompositionInstruction";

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
      "image), use make_ads instead.",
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
      // ⚠️ GATED 2026-08-16, same hole as make_ads and make_ads with action copy_reference: a
      // composition carries a headline and is an ad, so it earns the same check.
      const result = await renderCreativeChecked({
        advertiser: context?.brandKit?.business_name || null,
        headline: headline || null,
        // One image: somebody is waiting. See renderCreativeChecked's header
        // for the measurement and generateAdImage for the same call.
        enabled: false,
        meter: context?.meter,
        progressLabels: ["Combining your images"],
        renderArgs: {
        intent: "compose",
        approvedPrompt: buildCompositionInstruction({ prompt, headline }),
        // Order matters: the instruction refers to the images by position.
        imageUrls: [subject_image_url, background_image_url],
        model: context?.imageModel,
        ctx: context,
        errorCopy: { error: "Couldn't combine those images." },
        destination: {
          kind: "chat",
          derivationType: "composed",
          prompt: prompt || null,
          sourceImageUrl: subject_image_url, // inherit the subject creative's ad box
        },
        },
      });
      if (!result.ok) {
        return JSON.stringify({ error: result.error, suggestion: result.suggestion });
      }
      return JSON.stringify({ generated_images: [result.entry] });
    },
  });
}
