/**
 * Shared ad-image generation — the core of generate_ad, factored out so
 * propose_creative can generate the same way and surface the result directly on
 * the creative approval card (no separate "save" image card).
 *
 * Places one or more product images into a generated scene (nano-banana keeps each
 * product unchanged). Persists the result via emitGeneratedImage and returns the
 * envelope entry ({ id, url, ... }).
 */

import { editImage as runEditImage, generateImage as runGenerateImage } from "@/services/fal";
import { buildAdInstruction } from "@/lib/ads/creative/buildAdInstruction";
import { meterFor } from "@/lib/billing/credits";
import { fetchProductGrounding } from "@/lib/ai/shared/productImages";
import { artDirectAd } from "@/lib/ai/agents/blot/creativePhase/generation/artDirectAd";
import { registerForAdIndex } from "@/lib/ai/agents/blot/creativePhase/generation/buildArtDirectorPrompt";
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
  // Which ad in a run this is. Only used to rotate the visual register so two
  // ads asked for back to back don't come back as the same shot.
  adIndex = 0,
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

  // No product photo is NOT a dead end. It used to return "No product image to
  // build an ad from", which meant a business that had not photographed its
  // product — and every SaaS or service business, which has nothing to
  // photograph — could not produce a single ad.
  //
  // The ad is the same job either way: an angle, a reason this buyer acts, an
  // awareness stage, an offer, words on the image. The only thing that changes
  // is whether the image model gets a reference photo alongside the prompt, or
  // the prompt alone. Same art director writes both.
  const referenceUrls = products.map((p) => p.url).filter(Boolean);
  const hasProductPhoto = referenceUrls.length > 0;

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
  const directed = await artDirectAd({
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
    // The deterministic spread the campaign path has always used and this one
    // never did. siblingDirections only helps when a previous ad already came
    // back, so a chat user asking for two ads in a row — and every productless
    // ad, where the model has no photo anchoring it to something specific — got
    // the same register twice. It is a STARTING POINT, not a lock; the art
    // director can leave it.
    assignedRegister: registerForAdIndex(adIndex),
    productImageUrls: referenceUrls,
  });

  const instruction = directed?.prompt || buildAdInstruction({
    // The template has no concept of an angle, so give it the next best thing to
    // draw toward rather than an empty string.
    prompt: scene || angle?.hook || angle?.label || "",
    products,
    headline: overlayText || null,
    business,
  });
  const progress = startImageProgress(context, ["Designing your ad image", SAVE_IMAGE_STEP]);
  // The ONE branch. With a photo the model edits around a locked product; with
  // none it renders the whole frame from the brief. Both are metered the same
  // way and both come back as { ok, url }.
  const result = hasProductPhoto
    ? await runEditImage({ imageUrls: referenceUrls, instruction, model: context?.imageModel, meter: meterFor(context, "image") })
    : await runGenerateImage({
        instruction,
        model: context?.imageModel,
        // needsText is a HARD capability when the concept renders words, and a
        // productless ad leans on its overlay far more than a product shot does.
        needsText: Boolean(overlayText || cta || (callouts || []).length),
        meter: meterFor(context, "image"),
      });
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
    sourceImageUrl: referenceUrls[0] || null,
  });
  progress.finish();
  return { ok: true, entry };
}
