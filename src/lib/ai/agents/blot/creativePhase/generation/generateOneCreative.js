/**
 * generateOneCreative — produce ONE ad's image + copy for a single angle.
 *
 * The shared core of the image-first creative phase, used by:
 *   - generate_creative tool (curate gear): emits a chat card with a
 *     "Use this creative" button; the user's click binds it into a box.
 *   - generate_remaining_creatives tool (generate-all gear): auto-binds each
 *     result into its box server-side.
 *
 * Image and copy are independent, so they run in parallel:
 *   - image: buildAdInstruction + Fal editImage (same path as generate_ad)
 *   - copy:  buildCreativePhaseContext + generateSingleAd (same path as runBatch)
 *
 * Returns { imageResult, generatedCopy, scene } — or { error } when there's no
 * usable product image. Callers inspect imageResult.ok for image failures.
 *
 * Pass a pre-built `creativeCtx` to skip rebuilding the (expensive) brand /
 * anchor context — the generate-all loop builds it once and reuses it across
 * every box.
 */

import { editImage as runEditImage } from "@/services/fal";
import { buildAdInstruction } from "@/lib/ads/creative/buildAdInstruction";
import { resolveProductImages } from "@/lib/ai/shared/productImages";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { meterFor } from "@/lib/billing/credits";
import { buildCreativePhaseContext } from "../buildCreativePhaseContext";
import { generateSingleAd } from "./generateSingleAd";

export async function fetchProductGrounding(supabase, userId, productId) {
  if (!productId || !supabase || !userId) return null;
  const { data, error } = await supabase
    .from("products")
    .select("title, description")
    .eq("id", productId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.warn("[generateOneCreative] product lookup failed:", error.message);
    return null;
  }
  if (!data) return null;
  const imageByProductId = await resolveProductImages(supabase, userId, [productId]);
  return { ...data, image_url: imageByProductId[productId] || null };
}

export async function generateOneCreative({
  ctx,
  supabase,
  userId,
  plan,
  product = null,
  angle,
  adIndex,
  productImageUrls,
  productIds = null,
  scenePrompt = null,
  headlineInImage = null,
  creativeCtx = null, // optional pre-built context (generate-all reuses one)
}) {
  // Ground each reference image with its product's title/description when a
  // product_id was supplied (others stay ungrounded — the image is still the
  // source of truth for how the product looks).
  const products = await Promise.all(
    (productImageUrls || []).map(async (url, i) => {
      const grounded = await fetchProductGrounding(supabase, userId, productIds?.[i]);
      return {
        url: url || grounded?.image_url || null,
        title: grounded?.title || null,
        description: grounded?.description || null,
      };
    }),
  );
  const referenceUrls = products.map((p) => p.url).filter(Boolean);
  if (referenceUrls.length === 0) {
    return { error: "no_product_image" };
  }

  const scene =
    scenePrompt ||
    `A clean, scroll-stopping ad image for ${product?.title || "the product"}, true to this angle: ${angle?.label || "the brand"}.`;
  const instruction = buildAdInstruction({
    prompt: scene,
    products,
    headline: headlineInImage || null,
  });

  // Build the copy context only if the caller didn't hand us one.
  const ctxPromise = creativeCtx
    ? Promise.resolve(creativeCtx)
    : buildBrandKit(supabase, userId).then((brandKit) =>
        buildCreativePhaseContext({ supabase, userId, brandKit, plan, product, proposed: null }),
      );

  const imagePromise = runEditImage({
    imageUrls: referenceUrls,
    instruction,
    model: ctx?.imageModel,
    meter: meterFor(ctx, "image"),
  });

  const resolvedCtx = await ctxPromise;
  const copyPromise = generateSingleAd({
    ctx: resolvedCtx,
    angle,
    adIndex: Number.isInteger(adIndex) ? adIndex : 0,
  });

  const [imageResult, generatedCopy] = await Promise.all([imagePromise, copyPromise]);
  return { imageResult, generatedCopy, scene };
}
