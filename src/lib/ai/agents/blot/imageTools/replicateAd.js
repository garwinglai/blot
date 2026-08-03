/**
 * replicate_ad tool — recreate the STYLE of a reference ad (a competitor ad or
 * reel cover the user dragged in from Research) while featuring the user's OWN
 * elements: their product, their headshot, or both.
 *
 * e.g. "replicate this ad with my product", "make this ad but with my product
 * and my headshot instead of the model".
 *
 * Image-to-image with an ORDERED array. The reference is always the first image
 * (style source only — its text/logos/people are NOT copied); the user's element
 * images follow, each identity-locked. buildReplicationInstruction refers to the
 * images by position, so the order [reference, ...elements] is guaranteed here.
 *
 * Differs from:
 *  - generate_ad — builds a scene from TEXT around a product (no style reference).
 *  - compose_images — places a subject into a provided BACKGROUND (one subject,
 *    one scene). replicate_ad imitates a whole ad's look and can feature several
 *    locked elements (product + person) at once.
 */

import { tool } from "ai";
import { z } from "zod";
import { editImage as runEditImage } from "@/services/fal";
import { buildReplicationInstruction } from "@/lib/ads/creative/buildReplicationInstruction";
import { meterFor } from "@/lib/billing/credits";
import { emitGeneratedImage } from "./emitGeneratedImage";

export function createReplicateAdTool(context) {
  return tool({
    description:
      "Recreate the look and feel of a reference ad while featuring the user's " +
      "OWN elements (their product and/or their headshot/person) instead of the " +
      "ones the reference shows. Use when the user drags in an example ad (often " +
      "a competitor ad or reel from Research) and asks to 'replicate this ad with " +
      "my product', or to swap in their product AND a person/headshot. Pass " +
      "reference_image_url (the ad to imitate the STYLE of — never its text or " +
      "logos) and element_image_urls (the user's product/person images to " +
      "feature). Mark which elements are people via element_roles so their face " +
      "and likeness are preserved. For building a scene from text around a " +
      "product, use generate_ad; for placing a product into a background image, " +
      "use compose_images.",
    inputSchema: z.object({
      reference_image_url: z.string().url().describe(
        "URL of the reference ad whose style/composition to imitate. Its text, " +
        "logos, and the specific product/person it shows are NOT reproduced.",
      ),
      element_image_urls: z.array(z.string().url()).min(1).describe(
        "URLs of the user's own images to feature in the new ad — e.g. their " +
        "product photo and/or their headshot. Order is preserved.",
      ),
      element_roles: z.array(z.enum(["product", "person", "object"])).optional().describe(
        "Role for each element image, aligned by position with element_image_urls. " +
        "Mark a headshot/person as 'person' so their face and likeness stay locked; " +
        "default is 'product'.",
      ),
      prompt: z.string().optional().describe(
        "Optional direction in the user's terms (e.g. 'keep the product front and " +
        "center', 'make it sunnier'). Leave empty to imitate the reference faithfully.",
      ),
      headline: z.string().optional().describe(
        "Optional SHORT text to render in the image (e.g. '50% OFF'). Keep it brief.",
      ),
    }),
    execute: async ({ reference_image_url, element_image_urls, element_roles, prompt, headline }) => {
      try {
        const elements = element_image_urls.map((_, i) => ({
          role: element_roles?.[i] || null,
        }));
        const instruction = buildReplicationInstruction({
          elements,
          prompt: prompt || null,
          headline: headline || null,
        });

        // Order matters: reference first (style), then the locked elements.
        const result = await runEditImage({
          imageUrls: [reference_image_url, ...element_image_urls],
          instruction,
          model: context?.imageModel,
          meter: meterFor(context, "image"),
        });
        if (!result.ok) {
          return JSON.stringify({ error: result.error, suggestion: result.suggestion });
        }

        const entry = await emitGeneratedImage({
          ctx: context,
          sourceUrl: result.url,
          derivationType: "replicated",
          prompt: prompt || null,
          sourceImageUrl: element_image_urls[0], // inherit if built on a prior creative
          // Save on creation so build_campaign can bind this exact image by
          // asset id — a chat-only entry has no id and is silently dropped
          // at build, which is what produced a second, different ad image.
          autoSaveToLibrary: true,
        });
        return JSON.stringify({ generated_images: [entry] });
      } catch (err) {
        return JSON.stringify({
          error: "Couldn't replicate that ad.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
