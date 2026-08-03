/**
 * Shared ad-image generation — the core of generate_ad, factored out so
 * propose_creative can generate the same way and surface the result directly on
 * the creative approval card (no separate "save" image card).
 *
 * Places one or more product images into a generated scene (nano-banana keeps each
 * product unchanged). Persists the result via emitGeneratedImage and returns the
 * envelope entry ({ id, url, ... }).
 */

import { editImage as runEditImage } from "@/services/fal";
import { buildAdInstruction } from "@/lib/ads/creative/buildAdInstruction";
import { meterFor } from "@/lib/billing/credits";
import { fetchProductGrounding } from "@/lib/ai/shared/productImages";
import { emitGeneratedImage } from "./emitGeneratedImage";

/**
 * @param {Object} context — tool ctx ({ supabase, userId, conversationId, imageModel })
 * @param {Object} args
 * @param {string[]} args.productImageUrls — image URLs to build the ad around
 * @param {string[]} [args.productIds] — catalog ids aligned with the urls, for grounding
 * @param {string} args.prompt — the scene / ad direction
 * @param {string|null} [args.headline] — short text to render in the image
 * @returns {Promise<{ok: true, entry: Object} | {ok: false, error: string, suggestion?: string}>}
 */
export async function generateAdImage(context, { productImageUrls, productIds, prompt, headline = null }) {
  const products = await Promise.all(
    (productImageUrls || []).map(async (url, i) => {
      const product = await fetchProductGrounding(context.supabase, context.userId, productIds?.[i]);
      return {
        url: url || product?.image_url || null,
        title: product?.title || null,
        description: product?.description || null,
      };
    }),
  );

  const referenceUrls = products.map((p) => p.url).filter(Boolean);
  if (referenceUrls.length === 0) {
    return { ok: false, error: "No product image to build an ad from.", suggestion: "Attach a product photo or @-mention a product with an image." };
  }

  const instruction = buildAdInstruction({
    prompt,
    products,
    headline: headline || null,
    // Same who-is-this-for grounding the campaign path gets, so a chat ad can't
    // stage the wrong species either.
    business: {
      industry: context?.brandKit?.industry || null,
      audience: context?.brandKit?.target_audience || null,
    },
  });
  const result = await runEditImage({ imageUrls: referenceUrls, instruction, model: context?.imageModel, meter: meterFor(context, "image") });
  if (!result.ok) return { ok: false, error: result.error, suggestion: result.suggestion };

  const entry = await emitGeneratedImage({
    ctx: context,
    sourceUrl: result.url,
    derivationType: "generated",
    prompt,
    sourceImageUrl: referenceUrls[0],
    // Save on creation so build_campaign can bind this exact image by asset
    // id — a chat-only entry has no id and gets silently dropped at build.
    autoSaveToLibrary: true,
  });
  return { ok: true, entry };
}
