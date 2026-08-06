/**
 * generate_ad tool — create an advertising image that places one or more
 * products into a generated scene (e.g. "make a Christmas ad for this pet bed",
 * "put both of these together in a cozy cabin").
 *
 * Image-to-image: the product image(s) are the locked references (nano-banana
 * keeps each product unchanged and builds the scene around them). When the LLM
 * has catalog product_ids, we ground the instruction on the products' real
 * titles + descriptions (NOT baked-in examples — see buildAdInstruction).
 *
 * Use this for ads built AROUND a product in a DESCRIBED scene. For placing a
 * product into a scene the user PROVIDED as a background image, use
 * compose_images. For modifying an existing image, use edit_image.
 */

import { tool } from "ai";
import { z } from "zod";
import { generateAdImage } from "./generateAdImage";
import { clearImageProgress } from "./imageProgress";

export function createGenerateAdTool(context) {
  return tool({
    description:
      "Create an advertising image that places one or more products into a " +
      "generated scene. Use when the user wants an ad or marketing image built " +
      "around a product (or several products together), e.g. 'make a Christmas " +
      "ad for this' or 'put both of these in a cozy cabin'. Pass the product " +
      "image URLs (attached images, or @-mentioned products' images) and the " +
      "user's scene request. Pass product_ids (aligned with the image URLs) " +
      "when products were @-mentioned so the scene fits the real products. " +
      "Optionally a short headline to bake in, quoted exactly. For placing a " +
      "product into a background image the user provided, use compose_images. " +
      "For editing an existing image, use edit_image. This is the right tool for a " +
      "refresh creative too — generate here, then once the owner okays it, call " +
      "propose_creative with this image's id to add it to the live ad set.",
    inputSchema: z.object({
      product_image_urls: z.array(z.string().url()).optional().describe(
        "URLs of the product images to build the ad around — ONLY for images the owner " +
        "attached or shared this conversation. For a product in their catalog, pass " +
        "product_ids instead and leave this off; the real catalog photo is resolved " +
        "server-side. NEVER pass a brand logo, a competitor ad, or an existing ad's " +
        "creative here: whatever is in this list is treated as the product itself and " +
        "gets rendered as the product.",
      ),
      prompt: z.string().min(1).describe(
        "The scene / ad direction, in the user's terms. Do not invent extra subjects or props.",
      ),
      product_ids: z.array(z.string()).optional().describe(
        "Catalog product UUIDs (from the [ACTIVE PRODUCT] / [MENTIONS] block or the " +
        "campaign context's product line). Pass these ALONE for a catalog product — " +
        "the product's real photo and details are pulled server-side. Align by position " +
        "with product_image_urls only when you're also passing attached images.",
      ),
      headline: z.string().optional().describe(
        "Optional SHORT text to render in the image (e.g. '50% OFF'). Keep it brief.",
      ),
    }),
    execute: async ({ product_image_urls, prompt, product_ids, headline }) => {
      try {
        // Both inputs are optional so a catalog product can be named by id alone —
        // but one of them has to say WHAT the ad is of.
        if (!product_image_urls?.length && !product_ids?.length) {
          return JSON.stringify({
            error: "I need to know what the ad is of.",
            suggestion: "Pass the catalog product's id, or an image the owner attached.",
          });
        }
        const gen = await generateAdImage(context, {
          productImageUrls: product_image_urls,
          productIds: product_ids,
          prompt,
          headline,
        });
        if (!gen.ok) return JSON.stringify({ error: gen.error, suggestion: gen.suggestion });
        return JSON.stringify({ generated_images: [gen.entry] });
      } catch (err) {
        clearImageProgress(context);
        return JSON.stringify({
          error: "Couldn't generate that ad.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
