/**
 * generate_ad tool — create an advertising image that places a product into a
 * generated scene (e.g. "make a Christmas ad for this pet bed").
 *
 * Image-to-image: the product image is the locked reference (nano-banana keeps
 * the product itself unchanged and builds the scene around it). When the LLM
 * has a catalog product_id, we ground the instruction on the product's real
 * title + description (NOT baked-in examples — see buildAdInstruction).
 *
 * Use this for ads built AROUND a product. For modifying an existing image
 * (remove/recolor/background swap), use edit_image instead.
 */

import { tool } from "ai";
import { z } from "zod";
import { editImage as runEditImage } from "@/services/fal";
import { buildAdInstruction } from "@/lib/ads/creative/buildAdInstruction";
import { emitGeneratedImage } from "./emitGeneratedImage";

async function fetchProductGrounding(supabase, userId, productId) {
  if (!productId || !supabase || !userId) return null;
  const { data, error } = await supabase
    .from("products")
    .select("title, description, image_url")
    .eq("id", productId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.warn("[generate_ad] product lookup failed:", error.message);
    return null;
  }
  return data || null;
}

export function createGenerateAdTool(context) {
  return tool({
    description:
      "Create an advertising image that places a product into a generated " +
      "scene. Use when the user wants an ad or marketing image built around a " +
      "product, e.g. 'make a Christmas ad for this'. Pass the product image's " +
      "URL (the attached image, or the @-mentioned product's image) and the " +
      "user's scene request. Pass product_id when the product was @-mentioned " +
      "so the scene fits the real product. Optionally a short headline to bake " +
      "into the image, quoted exactly. For editing an existing image, use edit_image.",
    inputSchema: z.object({
      product_image_url: z.string().url().describe("URL of the product image to build the ad around."),
      prompt: z.string().min(1).describe(
        "The scene / ad direction, in the user's terms. Do not invent extra subjects or props.",
      ),
      product_id: z.string().optional().describe(
        "Catalog product UUID, if the product was @-mentioned. Used to ground the scene on the real product.",
      ),
      headline: z.string().optional().describe(
        "Optional SHORT text to render in the image (e.g. '50% OFF'). Keep it brief.",
      ),
    }),
    execute: async ({ product_image_url, prompt, product_id, headline }) => {
      try {
        const product = await fetchProductGrounding(context.supabase, context.userId, product_id);
        const referenceUrl = product_image_url || product?.image_url;
        if (!referenceUrl) {
          return JSON.stringify({
            error: "No product image to build an ad from.",
            suggestion: "Attach a product photo or @-mention a product with an image.",
          });
        }

        const instruction = buildAdInstruction({
          prompt,
          productTitle: product?.title || null,
          productDescription: product?.description || null,
          headline: headline || null,
        });

        const result = await runEditImage({ imageUrls: [referenceUrl], instruction });
        if (!result.ok) {
          return JSON.stringify({ error: result.error, suggestion: result.suggestion });
        }

        const entry = await emitGeneratedImage({
          ctx: context,
          sourceUrl: result.url,
          derivationType: "generated",
          prompt,
        });
        return JSON.stringify({ generated_images: [entry] });
      } catch (err) {
        return JSON.stringify({
          error: "Couldn't generate that ad.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
