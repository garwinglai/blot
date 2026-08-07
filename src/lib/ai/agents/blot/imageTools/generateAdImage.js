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
import { artDirectAd } from "@/lib/ai/agents/blot/creativePhase/generation/artDirectAd";
import { isArtDirectorEnabled } from "@/lib/ai/agents/blot/creativePhase/flag";
import { emitGeneratedImage } from "./emitGeneratedImage";
import { startImageProgress, SAVE_IMAGE_STEP } from "./imageProgress";

/**
 * The brand's visual identity in the shape the art director reads.
 *
 * buildCreativePhaseContext assembles this on the campaign path; chat only ever
 * has the raw brand kit, so pick the same fields off it rather than paying for
 * the whole (expensive) creative context just to reach the palette.
 */
function brandVisual(brandKit) {
  if (!brandKit) return null;
  return {
    colors: brandKit.colors || [],
    typography: brandKit.typography || [],
    visual_style_tags: brandKit.visual_style_tags || [],
    photography_style: brandKit.photography_style || null,
    visual_profile: brandKit.visual_profile || null,
  };
}

/**
 * @param {Object} context — tool ctx ({ supabase, userId, conversationId, imageModel })
 * @param {Object} args
 * @param {string[]} args.productImageUrls — image URLs to build the ad around
 * @param {string[]} [args.productIds] — catalog ids aligned with the urls, for grounding
 * @param {Object} [args.angle] — what the ad ARGUES ({ label, hook, buyer_reason, awareness })
 * @param {string|null} [args.scene] — the user's OWN art direction, verbatim. A lock.
 * @param {string|null} [args.overlayText] — the words to render on the image
 * @param {string[]} [args.callouts] — short benefit labels
 * @param {string|null} [args.cta] — button label
 * @param {string|null} [args.offer] — a real live offer
 * @param {string[]} [args.avoid] — shots this ad must not resemble
 * @returns {Promise<{ok: true, entry: Object} | {ok: false, error: string, suggestion?: string}>}
 */
export async function generateAdImage(context, {
  productImageUrls,
  productIds,
  angle = null,
  scene = null,
  overlayText = null,
  callouts = [],
  cta = null,
  offer = null,
  avoid = [],
}) {
  // Iterate the UNION of urls and ids, so a call that names only a catalog product
  // still resolves its real photo. Callers that can't reach a product's image URL
  // (the pinned campaign chat can't — consult_product_catalog reports has_image but
  // never the URL) would otherwise have to scavenge some other URL, and the nearest
  // one to hand is the brand logo. That shipped a logo printed on a blanket instead
  // of the product.
  const slots = Math.max((productImageUrls || []).length, (productIds || []).length);
  const products = await Promise.all(
    Array.from({ length: slots }, async (_, i) => {
      const url = productImageUrls?.[i] || null;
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
    return {
      ok: false,
      error: "No product image to build an ad from.",
      suggestion: "Attach a product photo, @-mention a product with an image, or pass the product's id so I can pull its catalog photo.",
    };
  }

  const business = {
    // Same who-is-this-for grounding the campaign path gets, so a chat ad can't
    // stage the wrong species either.
    industry: context?.brandKit?.industry || null,
    audience: context?.brandKit?.target_audience || null,
  };

  // ART DIRECTOR FIRST — the same one the campaign build uses, so an ad made in
  // chat is held to the same bar as an ad made by build_campaign. Without it
  // this path was still on the old assembled template: no brand palette, no
  // awareness, no craft floor, no text-treatment menu. Two ads for the same
  // product looked like they came from different companies depending on which
  // door the owner walked through.
  //
  // Returns null on failure or timeout and we fall straight through to the
  // template, same as the campaign path.
  const directed = isArtDirectorEnabled()
    ? await artDirectAd({
        product: products[0] || null,
        business,
        // The ARGUMENT, which is what separates an ad from a product photo. This
        // path had none: no angle, no awareness stage, no words on the image, so
        // "generate an ad for me" produced a nice lifestyle shot that said nothing.
        angle,
        offer: offer || null,
        headline: overlayText || null,
        callouts: callouts || [],
        cta: cta || null,
        brand: brandVisual(context?.brandKit),
        // What's already running or already been tested. This maps onto the art
        // director's "[ALREADY TAKEN] go somewhere visibly different" block, which
        // has existed since the beginning and which nothing has ever passed — so
        // a refresh could hand back a variation of the very ad it replaces, and
        // two ads in one set could come back as the same living room.
        siblingDirections: (avoid || []).filter(Boolean).slice(0, 4),
        // ONLY the user's own art direction. The tool used to pass whatever scene
        // one-liner the model wrote for itself, which arrived here as a
        // NON-NEGOTIABLE lock — so the model's own casual "clean lifestyle shot"
        // became an unbreakable spec and the art director had nothing left to
        // design. That is the same over-specification that made the campaign
        // path's written-out scenes produce one flat shot every time.
        userScene: scene || null,
        productImageUrls: referenceUrls,
      })
    : null;

  const instruction = directed?.prompt || buildAdInstruction({
    // The template has no concept of an angle, so give it the next best thing to
    // draw toward rather than an empty string.
    prompt: scene || angle?.hook || angle?.label || "",
    products,
    headline: overlayText || null,
    business,
  });
  const progress = startImageProgress(context, ["Designing your ad image", SAVE_IMAGE_STEP]);
  const result = await runEditImage({ imageUrls: referenceUrls, instruction, model: context?.imageModel, meter: meterFor(context, "image") });
  if (!result.ok) {
    progress.clear();
    return { ok: false, error: result.error, suggestion: result.suggestion };
  }

  progress.advance(1);
  const entry = await emitGeneratedImage({
    ctx: context,
    sourceUrl: result.url,
    derivationType: "generated",
    // What this ad is, for the library. The angle names it better than a scene
    // fragment does, and there often is no scene.
    prompt: scene || angle?.label || "",
    sourceImageUrl: referenceUrls[0],
  });
  progress.finish();
  return { ok: true, entry };
}
