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
import { editImage as runEditImage } from "@/services/fal";
import { buildAdInstruction } from "@/lib/ads/creative/buildAdInstruction";
import { emitGeneratedImage } from "./emitGeneratedImage";
import { meterFor } from "@/lib/billing/credits";
import { resolveProductImages } from "@/lib/ai/shared/productImages";

async function fetchProductGrounding(supabase, userId, productId) {
  if (!productId || !supabase || !userId) return null;
  // products has no image column — title/description come from the row, the
  // image is a signed URL resolved from the assets table.
  const { data, error } = await supabase
    .from("products")
    .select("title, description")
    .eq("id", productId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.warn("[generate_ad] product lookup failed:", error.message);
    return null;
  }
  if (!data) return null;
  const imageByProductId = await resolveProductImages(supabase, userId, [productId]);
  return { ...data, image_url: imageByProductId[productId] || null };
}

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
      "For editing an existing image, use edit_image.",
    inputSchema: z.object({
      product_image_urls: z.array(z.string().url()).min(1).describe(
        "URLs of the product images to build the ad around. Pass one for a " +
        "single-product ad, or several to feature multiple products together " +
        "in the same scene.",
      ),
      prompt: z.string().min(1).describe(
        "The scene / ad direction, in the user's terms. Do not invent extra subjects or props.",
      ),
      product_ids: z.array(z.string()).optional().describe(
        "Catalog product UUIDs, aligned by position with product_image_urls, " +
        "for any products that were @-mentioned. Used to ground the scene on " +
        "the real products.",
      ),
      headline: z.string().optional().describe(
        "Optional SHORT text to render in the image (e.g. '50% OFF'). Keep it brief.",
      ),
    }),
    execute: async ({ product_image_urls, prompt, product_ids, headline }) => {
      try {
        // One grounding slot per product image; resolve catalog title/description
        // for any that came with an aligned product_id (others stay ungrounded —
        // the image is still the source of truth for how the product looks).
        const products = await Promise.all(
          product_image_urls.map(async (url, i) => {
            const product = await fetchProductGrounding(context.supabase, context.userId, product_ids?.[i]);
            return {
              url: url || product?.image_url || null,
              title: product?.title || null,
              description: product?.description || null,
            };
          }),
        );

        const referenceUrls = products.map((p) => p.url).filter(Boolean);
        if (referenceUrls.length === 0) {
          return JSON.stringify({
            error: "No product image to build an ad from.",
            suggestion: "Attach a product photo or @-mention a product with an image.",
          });
        }

        const instruction = buildAdInstruction({ prompt, products, headline: headline || null });

        const result = await runEditImage({ imageUrls: referenceUrls, instruction, model: context?.imageModel, meter: meterFor(context, "image") });
        if (!result.ok) {
          return JSON.stringify({ error: result.error, suggestion: result.suggestion });
        }

        const entry = await emitGeneratedImage({
          ctx: context,
          sourceUrl: result.url,
          derivationType: "generated",
          prompt,
          sourceImageUrl: referenceUrls[0], // inherit if built on a prior creative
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
