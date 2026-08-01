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

import { editImage as runEditImage, removeBackground as runRemoveBackground } from "@/services/fal";
import { buildAdInstruction } from "@/lib/ads/creative/buildAdInstruction";
import { buildReplicationInstruction } from "@/lib/ads/creative/buildReplicationInstruction";

// Creative-phase image gen is nano-banana image-to-image with product
// references, which routinely runs 60-90s — past runFalOp's 60s default, so the
// default produced false timeouts AND then burned ~180s retrying at 60s before
// failing (the "repeated timeouts" the user hit on the 2nd ad). Give it real
// headroom and a single retry: worst case ~240s, which still fits Vercel's 300s
// budget for the one-ad-per-turn curate path. The generate-all path runs in a
// resumable background loop, so a longer timeout there only cuts spurious fails.
const CREATIVE_IMAGE_TIMEOUT_MS = 120_000;
const CREATIVE_IMAGE_MAX_RETRIES = 1;
import { fetchProductGrounding } from "@/lib/ai/shared/productImages";
import { getPlanProduct } from "@/lib/ads/plan/planAccessors";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { meterFor } from "@/lib/billing/credits";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { buildCreativePhaseContext } from "../buildCreativePhaseContext";
import { generateSingleAd } from "./generateSingleAd";
import { generateVisualConcept } from "./generateVisualConcept";
import { generateReplicationConcept } from "./generateReplicationConcept";

// fetchProductGrounding lives in @/lib/ai/shared/productImages (imported above)
// — shared with the generate_ad image tool instead of duplicated here.

/**
 * Meters every LLM copy/concept/vision call this creative build makes (via the ALS
 * store the router reads) using the userId/supabase already on the args — so the
 * creative TEXT calls are metered from ANY entry (chat build_campaign or the
 * build-ad-set-creatives route), not just the image bytes.
 */
export async function generateOneCreative(args) {
  const userId = args?.userId ?? args?.ctx?.userId;
  const supabase = args?.supabase ?? args?.ctx?.supabase;
  return runWithUsageMeter(
    userId && supabase ? { userId, supabase, action: "creative" } : null,
    () => generateOneCreativeImpl(args),
  );
}

async function generateOneCreativeImpl({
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
  directedScene = null, // pre-planned scene from the cohort diversity pass — when
                        // set, use it directly and SKIP the per-box art director
                        // (the set was already directed together for diversity)
  directedOverlayText = null, // cohort-decided on-image words for this ad (pairs
                              // with directedScene). null → no text / decide per-box.
  directedHook = null,  // pre-planned hook from the cohort brief pass — the copy
                        // LEADS with this exact line instead of re-inventing one
  useImageAsIs = false, // user's image is ad-ready — skip Fal, only write copy
  referenceAdUrls = [], // shared ad(s) to COPY the look of, featuring THIS product
  styleNote = null, // consistent-look overlay carried across a batch of ads
  aspectRatio = "1:1", // the preview's shape; square is the reused 1:1 variant
  suppressOverlayText = false, // force NO on-image text (the video path: model-
                               // rendered text warps/crops when animated, so the
                               // clip is clean and the message rides in the copy)
}) {
  // Ground each reference image with its product's title/description when a
  // product_id was supplied (others stay ungrounded — the image is still the
  // source of truth for how the product looks).
  let products = await Promise.all(
    (productImageUrls || []).map(async (url, i) => {
      const grounded = await fetchProductGrounding(supabase, userId, productIds?.[i]);
      return {
        url: url || grounded?.image_url || null,
        title: grounded?.title || null,
        description: grounded?.description || null,
      };
    }),
  );
  let referenceUrls = products.map((p) => p.url).filter(Boolean);

  // The product image is the BASE of every creative — user-shared images are
  // additions, not prerequisites. When the user shared nothing this turn, fall
  // back to the campaign's bound product image (resolved from the catalog) so
  // Blot never has to ask for, or block on, a product photo it already has.
  // Done in the shared core so both gears (curate + generate-all) get the same
  // guarantee.
  if (referenceUrls.length === 0) {
    const fallbackProductId =
      product?.product_id || product?.id || getPlanProduct(plan?.plan_data)?.product_id || null;
    const grounded = await fetchProductGrounding(supabase, userId, fallbackProductId);
    if (grounded?.image_url) {
      products = [{
        url: grounded.image_url,
        title: grounded.title || null,
        description: grounded.description || null,
      }];
      referenceUrls = [grounded.image_url];
    }
  }
  if (referenceUrls.length === 0) {
    return { error: "no_product_image" };
  }

  // Build the copy context only if the caller didn't hand us one. Needed on
  // both paths — even an ad-ready image still ships with Meta-level copy
  // (primary text + headline).
  const ctxPromise = creativeCtx
    ? Promise.resolve(creativeCtx)
    : buildBrandKit(supabase, userId).then((brandKit) =>
        buildCreativePhaseContext({ supabase, userId, brandKit, plan, product, proposed: null }),
      );

  // Ad-ready path: the user's image IS the finished ad. Skip Fal entirely (no
  // image credits burned) and use the provided image directly. We still write
  // the copy so the ad has primary text + headline for Meta; the user can edit
  // it in the form. The first reference URL is the image the user pointed at.
  if (useImageAsIs) {
    const resolvedCtx = await ctxPromise;
    const generatedCopy = await generateSingleAd({
      ctx: resolvedCtx,
      angle,
      adIndex: Number.isInteger(adIndex) ? adIndex : 0,
      directedHook,
    });
    return {
      imageResult: { ok: true, url: referenceUrls[0] },
      generatedCopy,
      scene: null,
    };
  }

  // COPY-A-REFERENCE-AD path: the user shared a competitor/reference ad and
  // wants its LOOK on THEIR product. Recreate the reference's style/composition
  // with the product locked in — the same engine as the replicate_ad studio
  // tool (buildReplicationInstruction). Critically, the product here is the
  // campaign's REAL product (resolved into `products` above — productImageUrls
  // is empty on this path, so the catalog fallback ran), NOT the shared ad. The
  // reference ad stays whole (its scene IS the style); only the product element
  // is cut out for a clean placement. Order matters: [reference, product].
  if (Array.isArray(referenceAdUrls) && referenceAdUrls.filter(Boolean).length > 0) {
    const referenceAdUrl = referenceAdUrls.filter(Boolean)[0];
    const resolvedCtx = await ctxPromise;
    const copyPromise = generateSingleAd({
      ctx: resolvedCtx,
      angle,
      adIndex: Number.isInteger(adIndex) ? adIndex : 0,
      directedHook,
    });
    const productCutout =
      (await runRemoveBackground(referenceUrls[0], { meter: meterFor(ctx, "image") })) || referenceUrls[0];

    // LLM ART DIRECTION with vision into BOTH the reference ad and the product —
    // it reads what makes the reference work and writes a concrete plan to stage
    // THIS product in that style for this angle. That direction (not a generic
    // template) becomes the instruction's creative content; buildReplicationInstruction
    // only adds the mechanical rails (product identity lock, imitate-look-not-content).
    // Falls back to the user's hint, then to the bare rails, if the call is flaky.
    const concept = await generateReplicationConcept({
      creativeCtx: resolvedCtx,
      angle,
      product,
      productImageUrls: [productCutout],
      referenceAdUrl,
    });
    const direction = concept?.scene || scenePrompt || null;

    const instruction = buildReplicationInstruction({
      elements: [{ role: "product", note: products[0]?.title || null }],
      prompt: direction,
      headline: headlineInImage || null,
    });
    const imagePromise = runEditImage({
      imageUrls: [referenceAdUrl, productCutout],
      instruction,
      model: ctx?.imageModel,
      aspectRatio,
      timeoutMs: CREATIVE_IMAGE_TIMEOUT_MS,
      maxRetries: CREATIVE_IMAGE_MAX_RETRIES,
      meter: meterFor(ctx, "image"),
    });
    const [imageResult, generatedCopy] = await Promise.all([imagePromise, copyPromise]);
    return { imageResult, generatedCopy, scene: concept?.scene || null };
  }

  // ALWAYS cut the product out of its background before generating. This path
  // builds a brand-new scene per angle, so the seed's original background is
  // discarded regardless — and a clean, isolated subject keeps the old setting
  // from bleeding into the new ad. Done unconditionally rather than on an
  // LLM-set flag: a bare product shot still photographs against *some* surface,
  // and we can't trust the model to flag every busy seed. Cheap (birefnet),
  // best-effort per image — a failed cutout falls back to the original URL, so
  // generation never blocks on it. The ad-ready path returned above, so by here
  // we are always generating a fresh ad.
  const seedUrls = await Promise.all(
    referenceUrls.map(async (url) => {
      const cut = await runRemoveBackground(url, { meter: meterFor(ctx, "image") });
      return cut || url;
    }),
  );

  // Resolve the copy context once — both the copy and the art-direction call
  // ground on the same brand/product facts. Kick off copy immediately so it runs
  // in parallel with the visual concept + image.
  const resolvedCtx = await ctxPromise;
  const copyPromise = generateSingleAd({
    ctx: resolvedCtx,
    angle,
    adIndex: Number.isInteger(adIndex) ? adIndex : 0,
  });

  // ART DIRECTION. When the caller pre-planned this ad's scene as part of a
  // COHORT pass (planCohortVisualDirections directs the whole set together so the
  // ads spread across distinct environments/lighting/camera), use it directly and
  // skip the per-box call — the diversity was already coordinated across siblings.
  // Otherwise (one-at-a-time curation) art-direct THIS angle on its own: translate
  // its strategy into a concrete scene so the ad looks distinct and on-message,
  // instead of a generic hero shot. scenePrompt is the user's explicit scene hint;
  // styleNote is a consistent-style overlay across a batch. The per-box art
  // director is a QUALITY-PRESERVING fallback for a failed cohort pass — still a
  // real, art-directed scene.
  let scene = directedScene || null;
  // On-image text is the art director's call. The cohort pass decides it alongside
  // the scene (directedOverlayText); the per-box fallback decides it in the same
  // call. An explicit headlineInImage (studio override) still wins when set.
  let overlayText = suppressOverlayText ? null : (directedOverlayText || null);
  if (!scene) {
    const visual = await generateVisualConcept({
      creativeCtx: resolvedCtx,
      angle,
      product,
      // The user's explicit scene hint (if any) leads the art director.
      userHint: scenePrompt,
      styleNote,
      // Give the art director eyes on the real product (the clean cut-outs) so the
      // scene it designs physically fits the actual object, not just its name.
      productImageUrls: seedUrls,
    });
    scene = visual?.scene || scenePrompt || null;
    if (visual?.overlay_text && !suppressOverlayText) overlayText = visual.overlay_text;
  }
  // HONEST FAILURE over a degraded ad: if no real scene could be art-directed,
  // do NOT ship a generic "product on a background" filler. Leave the box open
  // with an honest status so the owner can retry — a bland ad spends real money.
  // (Returns before any Fal credits are burned.)
  if (!scene) {
    return { error: "art_direction_failed" };
  }

  // NO auto style anchor. Blot only ever looks at images the USER provided: the
  // product photo (the seed) and, on the explicit "make an ad like this" path, a
  // reference the user pointed at (handled above). Auto-picking a "brand look"
  // image used to feed Blot's OWN prior generated ads back in (they save as
  // category "lifestyle", indistinguishable from a real brand photo), collapsing
  // every set to one aesthetic. The look now comes from the product + the
  // art-directed brief.
  const instruction = buildAdInstruction({
    prompt: scene,
    products,
    // Explicit override first, else the art director's decision (may be null).
    headline: headlineInImage || overlayText || null,
  });

  const imagePromise = runEditImage({
    imageUrls: seedUrls,
    instruction,
    model: ctx?.imageModel,
    aspectRatio,
    timeoutMs: CREATIVE_IMAGE_TIMEOUT_MS,
    maxRetries: CREATIVE_IMAGE_MAX_RETRIES,
    meter: meterFor(ctx, "image"),
  });

  const [imageResult, generatedCopy] = await Promise.all([imagePromise, copyPromise]);
  // imageResult carries { ok, url, width, height } — the dims flow onto the
  // creative card so the saved 1:1 asset records its native resolution. The
  // 4:5 / 9:16 variants are produced later by reframing this approved image
  // (see the use-creative route), so no seed/scene needs to ride along here.
  return { imageResult, generatedCopy, scene };
}
