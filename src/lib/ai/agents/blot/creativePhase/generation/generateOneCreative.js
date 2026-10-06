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
 * Returns { imageResult, generatedCopy, instruction } — or { error } when there's
 * no usable product image or no angle to work from. Callers inspect
 * imageResult.ok for image failures; `instruction` is the exact text the image
 * model received, and is present even when the image call failed.
 *
 * Pass a pre-built `creativeCtx` to skip rebuilding the (expensive) brand /
 * anchor context — the generate-all loop builds it once and reuses it across
 * every box.
 */

// removeBackground stays a direct Fal call on purpose: a cutout is mechanical, not
// a creative decision, so it is deliberately outside the approval gate (issue #8).
import { removeBackground as runRemoveBackground } from "@/services/fal";
import { formatMoney } from "@/lib/utils/money";
import { renderCreative } from "@/lib/ads/creative/renderCreative";
import { resolveBrandLogoUrl } from "@/lib/ads/creative/resolveBrandLogo";
import { loadCustomerQuotes } from "@/services/brand/businessFacts";
import { buildAdInstruction } from "@/lib/ads/creative/buildAdInstruction";
import { buildAngleBrief, techniqueFor } from "@/lib/ads/creative/angleDirection";
import { layoutForAdIndex } from "@/lib/ads/creative/adLayouts";
import { artDirectAd } from "./artDirectAd";
import { pictureFaults, termsFromCreativeCtx } from "@/lib/ads/campaignFlow/angles/pictureFaults";
import { brandIdentityTail } from "@/lib/ads/creative/brandIdentityTail";
import { renderCreativeChecked } from "./renderCreativeChecked";
import { registerForAdIndex, hexes } from "./buildArtDirectorPrompt";
import { resolvePeopleSource, canDepictPerson } from "@/lib/ads/creative/resolvePeopleSource";
import { resolveReviewProof, canQuoteCustomer, reviewsFromAnchors } from "@/lib/ads/creative/resolveReviewProof";
import { resolveProofInventory, printableProof } from "@/lib/ads/creative/proofInventory";
import { resolveBusinessType } from "./businessTypeRegisters";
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
import { generateReplicationConcept } from "./generateReplicationConcept";
import { logEvent } from "@/lib/utils/eventLog";
import { measureImageRatio } from "@/lib/ads/creative/measureImageRatio";
import { DEFAULT_AD_IMAGE_ASPECT } from "@/lib/ads/creative/aspectRatio";
import { fontFamilies } from "@/lib/brand/fontFamilies";
import { isV2 } from "@/lib/ads/creative/v2/flag";
import { renderV2Creative } from "@/lib/ads/creative/v2/render/renderV2Creative";
import { objectiveCta } from "@/lib/ads/creative/objectiveCta";

const hasOwnerScene = (scenePrompt) => typeof scenePrompt === "string" && scenePrompt.trim().length > 0;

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
  agreedCopy = null,
  productImageUrls,
  productIds = null,
  scenePrompt = null,
  headlineInImage = null,
  creativeCtx = null, // optional pre-built context (generate-all reuses one)
  replacingDirection = null, // on a REDRAW, what the shot being replaced looked like
  siblingDirections = [],    // one-liners for the other ads in this set, so far
  peerAdIndexes = [],        // the OTHER ads in this set, so their slots can be avoided
  cardScene = null,   // carousel scaffolding: this card's role in the story. Added
                      // to the angle brief (not a user scene, so it doesn't lock
                      // the image model into literal mode).
  cardArgument = null, // what THIS card's line has to do (see carouselBeats.js).
                      // Travels with cardScene into the COPY pass, because a
                      // distinct picture with the angle's hook pasted on it is
                      // still the same card — that pairing is what made three
                      // cards read as three paraphrases of one line.
  directedCallouts = [], // up to 2 short benefit labels from the cohort brief pass.
                         // Drawn only by the layouts with room for them; never
                         // affects WHICH layout this ad gets.
  // ⚠️ WAS `directedCta`. A drawn pill is an interactive element that does not work,
  // which Meta prohibits, and the platform draws the real one under the picture anyway.
  // These words state the fact that makes acting feel safe. Art director only — the
  // template layouts have no place for it.
  directedReassurance = null,
  directedOverlayText = null, // cohort-decided on-image words for this ad, written
                              // alongside the hook. null → no text on the image.
  directedReplaces = null,    // what this product displaces ("disposable pee pads"),
                              // named by the cohort brief pass. Only the side-by-side
                              // layout uses it; null → the generic phrasing.
  directedHook = null,  // pre-planned hook from the cohort brief pass — the copy
                        // LEADS with this exact line instead of re-inventing one
  priorAdsInAngle = [], // ads already written for this angle. The copy pass is
                        // told to open DIFFERENTLY from these; without it a
                        // second ad on an angle restates the first one's line.
  useImageAsIs = false, // user's image is ad-ready — skip Fal, only write copy
  referenceAdUrls = [], // shared ad(s) to COPY the look of, featuring THIS product
  replicateExactly = false, // reference path only: keep the reference's exact
                            // layout and swap in product + words, instead of
                            // restaging the scene in its style. User's choice.
  styleNote = null, // the USER's own "keep this look" ask, carried across a batch.
                    // Never Blot's invented aesthetic — it lands verbatim in the
                    // image prompt, which is exactly how a set flattens.
  // ⚠️ 4:5, NOT 1:1. The campaign build shipped square into every placement and never
  // produced another crop, because the reframe is an on-demand route no build path
  // calls. Portrait is the largest still footprint Meta gives in the feed and crops
  // down to square cleanly. See DEFAULT_AD_IMAGE_ASPECT.
  aspectRatio = DEFAULT_AD_IMAGE_ASPECT,
  suppressOverlayText = false, // force NO on-image text (the video path: model-
                               // rendered text warps/crops when animated, so the
                               // clip is clean and the message rides in the copy)
  approvedScene = null, // { scene, angle_hash, approved_at } — the picture the OWNER
                        // agreed for this ad (issue #8). When present its `scene` IS
                        // the image prompt: the art director is skipped entirely,
                        // because re-running it would discard what they approved and
                        // render something else that still looks like an ad.
                        // Transferred onto the box at seed time by applyApprovedScenes.
  skipCopy = false, // produce the IMAGE only and return generatedCopy: null. Used
                    // by the per-ad "regenerate the image" action, where the copy
                    // on the box is the user's and must survive untouched —
                    // writing it would be wrong, and generating it would be a
                    // paid LLM call thrown away.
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
  // Still nothing? Build the ad anyway, from the brief alone.
  //
  // This used to return `no_product_image`, which buildCohortCreatives treats as
  // non-retryable — so a campaign for a product with no photo produced zero ads
  // and stopped, and there was no path at all for a business with nothing to
  // photograph. The angle, the buyer reason, the awareness stage and the offer
  // are all still here; only the reference pixels are missing. The art director
  // writes the whole frame instead of directing around a locked product.
  let hasProductPhoto = referenceUrls.length > 0;

  // ⚠️ THE REFERENCE CANNOT ALSO BE THE PRODUCT. When the image the user shared is
  // both the layout to copy AND the catalog photo we resolved, the instruction
  // becomes circular: "place the product shown in the second image into the spot
  // the first image's subject occupies" — pointing at one picture twice, and
  // telling the model to swap something into itself. It resolves that by inventing
  // a difference. Same failure the productless branch was written for: an
  // instruction about an image that isn't really there.
  //
  // Keeping the REFERENCE and dropping the duplicate product element is the right
  // way round — the reference is the thing the user actually picked.
  const referenceForCompare = (referenceAdUrls || []).filter(Boolean)[0] || null;
  if (hasProductPhoto && referenceForCompare) {
    const sameImage = (a, b) => {
      if (!a || !b) return false;
      if (a === b) return true;
      // Signed urls rotate their token on every resolve, so compare the PATH —
      // the same lesson the old chat prompt drafts learned keying a draft on a signed url.
      try {
        const ua = new URL(a); const ub = new URL(b);
        return ua.origin === ub.origin && ua.pathname === ub.pathname;
      } catch { return false; }
    };
    if (sameImage(referenceUrls[0], referenceForCompare)) {
      referenceUrls = [];
      products = [];
      hasProductPhoto = false;
    }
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
    const generatedCopy = skipCopy
      ? null
      : await generateSingleAd({
          ctx: await ctxPromise,
          angle,
          adIndex: Number.isInteger(adIndex) ? adIndex : 0,
          directedHook,
          priorAdsInAngle,
        });
    return {
      imageResult: { ok: true, url: referenceUrls[0] },
      generatedCopy,
      // Nothing was generated — these are the user's own pixels, so there is no
      // prompt to record against them.
      instruction: null,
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
  //
  // ⚠️ AN AD WRITTEN ON V2 FROM A REFERENCE IS DRAWN ON V2 WITH IT (migration item 4, 2026-10-03):
  // writeOpenBoxes wrote it from the reference's read, and the drawing step sees the image below.
  const v2Route = isV2(angle) && !suppressOverlayText && !cardScene && !hasOwnerScene(scenePrompt) && !approvedScene?.scene && !angle.picture_direction;
  if (!v2Route && Array.isArray(referenceAdUrls) && referenceAdUrls.filter(Boolean).length > 0) {
    const referenceAdUrl = referenceAdUrls.filter(Boolean)[0];
    const resolvedCtx = await ctxPromise;
    const copyPromise = skipCopy
      ? Promise.resolve(null)
      : generateSingleAd({
          ctx: resolvedCtx,
          angle,
          adIndex: Number.isInteger(adIndex) ? adIndex : 0,
          directedHook,
          priorAdsInAngle,
        });
    // INSPIRED restages the product into a new scene, so a clean cutout helps —
    // the old setting can't bleed into the new composition. EXACT does not:
    // the chat replicate_ad tool (the path that actually produces good exact
    // replications) hands the product photo over AS SHOT, and a floating cutout
    // is what pushes the model toward the bare-product-on-a-backdrop render this
    // mode already had to be fixed for once. Keep the two inputs identical to
    // the chat path on exact — same instruction builder, same image shapes.
    //
    // ⚠️ NO PRODUCT PHOTO IS A REAL CASE, and this branch used to assume one always
    // existed. For a SaaS or service business `referenceUrls` is empty, so this read
    // `referenceUrls[0]` → undefined, paid birefnet to cut out nothing, and handed
    // the image model [reference, undefined] — silently filtered down to one image
    // by editImage. The instruction still said "you are given 2 images... the second
    // is a product, keep its design exactly as shown" and "place the provided
    // product where the reference's product sits", all pointing at an image that was
    // never sent. A model told to preserve a product it cannot see invents one. So
    // when there is nothing to swap in, the reference goes alone and every
    // product-lock instruction is dropped rather than left dangling.
    const productCutout = !hasProductPhoto
      ? null
      : replicateExactly
        ? referenceUrls[0]
        : (await runRemoveBackground(referenceUrls[0], { meter: meterFor(ctx, "image") })) || referenceUrls[0];

    // EXACT mode deliberately skips the art-direction pass below. That step reads
    // the reference and WRITES A NEW SCENE for this product — creative by design,
    // and the single biggest source of drift when the user asked for the same
    // layout back. Describing a picture in words and re-rendering it can't return
    // the original. So on exact we hand the reference straight to the image model
    // with swap-only rails, and pass no direction (scenePrompt still applies if
    // the user explicitly asked for a change). It also saves an LLM call.
    // ⚠️ THE APPROVED SHOT WINS HERE TOO (issue #8). This branch used to art-direct
    // itself unconditionally, so a replicated ad rendered a scene the owner had never
    // seen — the gate was open on exactly the path they cared most about, since a
    // reference ad is something they picked out by hand. propose_ad_scenes drafts this
    // text with the same vision call, so honouring it costs nothing and skips a call.
    const approvedReplication = typeof approvedScene?.scene === "string"
      ? approvedScene.scene.trim()
      : "";
    let direction = null;
    if (approvedReplication) {
      direction = approvedReplication;
    } else if (replicateExactly) {
      direction = scenePrompt || null;
    } else {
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
        productImageUrls: [productCutout].filter(Boolean),
        referenceAdUrl,
      });
      direction = concept?.scene || scenePrompt || null;
    }

    // THE ADVERTISER'S OWN MARK. Without it the model was told to "leave out the
    // reference's logo and write the brand name as the user's own" and given nothing
    // to write it with, so a replicated ad shipped still wearing the reference
    // brand's logo. The logo rides LAST so the instruction's ordinals line up with
    // the image array below. Null when they have no logo on file, in which case the
    // element is dropped rather than described.
    const logoUrl = await resolveBrandLogoUrl(supabase, userId);

    // ⚠️⚠️ AN EXACT REPLICATION MUST CARRY THIS ADVERTISER'S WORDS. IT CARRIED NONE.
    //
    // `overlayText` is computed ~100 lines below, AFTER this branch has returned, so
    // this path only ever saw `headlineInImage` — a studio-only override that is null
    // on every campaign build. buildReplicationInstruction therefore got headline:null,
    // skipped its "Set the main headline to …" line, and was left saying only "rewrite
    // its wording to suit this product" with nothing to rewrite it TO.
    //
    // The image model filled that gap the only way it could: from the reference's own
    // words. Dogfooded 2026-08-13 replicating a competitor's ad — the layout came back
    // perfect and the copy came back as a paraphrase of THEIR positioning: "You're
    // writing. Not marketing. / Your AI Copywriter can handle it. / AI Writing Agents
    // for content, emails & social." Blot is a Meta ads tool. The ad had been fed
    // "Builders build. Blot runs the ads." and never saw it. Worse than a wrong
    // headline: a polished, runnable ad for a product that does not exist.
    //
    // The words are already being written — `copyPromise` is in flight above. Joining
    // it here costs the exact path its copy/image parallelism, which is the correct
    // trade: on a replication the words ARE the swap, and image and copy now tell the
    // same story instead of two. Falls back to the hook the plan agreed, then the
    // angle's own, so a copy failure degrades to a real line rather than to silence.
    // ⚠️ AND IT MUST CARRY THE WORDS THIS AD ALREADY SAYS. Same bug as above, one
    // rung further in. The chain below reached for freshly-written copy and then
    // the angle's hook, and never for `directedOverlayText` — which is precisely
    // where "keep the words" arrives from a redraw (resolveOverlay) and where the
    // cohort brief's agreed line arrives from a build. Dogfooded 2026-08-17: a
    // NomoHaus ad reading "There's a better-looking way." was redrawn against a
    // dragged-in reference with "keep the words", and the prompt set the headline
    // to the angle's hook instead — while Blot reported the words were kept.
    // Same class of lie as the dropped reference, and surfaced by fixing it.
    let replicationHeadline = headlineInImage || (suppressOverlayText ? null : directedOverlayText) || null;
    // The blocks UNDER the headline. Same failure, one level down: a block with no
    // content supplied gets paraphrased from the reference, so a competitor's price
    // and product description shipped as fact. See buildReplicationInstruction.
    let replicationSupport = null;
    let replicationPrice = null;
    // ⚠️ COMPUTED FOR BOTH FIDELITIES, and it used to be exact-only. The inspired
    // path had no idea what the advertiser sells, so it wrote about the only
    // business it could see — the reference's. Live 2026-08-14 that shipped an ad
    // reading "Seamless file sharing, storage & collaboration" for a Meta ads tool.
    // The name alone is not enough: this account's product row is titled "blot sub",
    // which nothing can be written from. The description carries the weight.
    const trimStr = (s) => (typeof s === "string" ? s.trim() : "");
    const replicationDetail =
      trimStr(resolvedCtx?.product?.description) || trimStr(resolvedCtx?.business?.description);
    const replicationFacts =
      [trimStr(resolvedCtx?.product?.title), replicationDetail].filter(Boolean).join(" — ") || null;
    if (replicateExactly) {
      const copyForImage = await copyPromise.catch(() => null);
      replicationHeadline =
        replicationHeadline
        || copyForImage?.headline?.trim()
        || (typeof directedHook === "string" ? directedHook.trim() : "")
        || (typeof angle?.hook === "string" ? angle.hook.trim() : "")
        || null;
      replicationSupport = copyForImage?.description?.trim() || null;
      // Whole units: an ad shows "$59/month" or "€49/month", never "$59.00".
      // The currency is the advertiser's, not ours — this string is rendered
      // into the picture, so a dollar sign here ships a dollar sign on the ad.
      const cents = resolvedCtx?.product?.price_cents;
      if (Number.isFinite(cents) && cents > 0) {
        replicationPrice = formatMoney(cents, resolvedCtx?.market?.currency || "USD", { precision: "auto" });
      }
    }

    const instruction = buildReplicationInstruction({
      // No product photo → no element to identity-lock. Claiming one leaves the
      // model guarding an image it was never given.
      elements: [
        ...(hasProductPhoto ? [{ role: "product", note: products[0]?.title || null }] : []),
        ...(logoUrl ? [{ role: "logo" }] : []),
      ],
      prompt: direction,
      headline: replicationHeadline,
      supportText: replicationSupport,
      priceLabel: replicationPrice,
      productFacts: replicationFacts,
      fidelity: replicateExactly ? "exact" : "inspired",
      brandName: resolvedCtx?.business?.name || null,
      // The advertiser's own colours. Applied on the inspired path, where we are
      // building a NEW ad in the reference's style and the palette should be
      // theirs — the ad and the page it clicks through to have to look like one
      // company. Exact replication keeps the reference's palette on purpose: the
      // owner asked for that layout, and recolouring it is re-rendering.
      brandColors: hexes(resolvedCtx?.brand?.visual?.colors),
      // ⚠️ WHAT THIS ADVERTISER ACTUALLY SELLS. Replication was the last creative
      // path that never asked, so every one of them spoke as if it were swapping a
      // physical SKU: live 2026-08-13 an event-florals business was told to keep
      // its service's "label". The art director has been business-typed since
      // businessTypeRegisters existed; this makes the two agree.
      businessType: resolveBusinessType({
        industry: resolvedCtx?.business?.industry || null,
        description: resolvedCtx?.business?.description || null,
        hasProductPhoto,
      }),
    });
    // ...and the reference's CROP is the layout too, so exact must not be forced
    // to the cohort's ratio — re-framing a portrait reference to come back square
    // is re-rendering, which is the whole thing exact mode exists to avoid. But
    // passing NOTHING doesn't hold either: the model follows the source only
    // approximately, and a square reference came back 1104x960, which Meta then
    // crops — taking a bite out of the layout we were preserving. So measure the
    // reference and ask for its own shape. Unmeasurable → omit, as before.
    const referenceRatio = replicateExactly ? await measureImageRatio(referenceAdUrl) : null;
    // Checked: a replication can come back with the reference brand's mark still
    // in it, or a headline clipped by the frame, and both are invisible to every
    // other guard in this pipeline.
    const imagePromise = renderCreativeChecked({
      advertiser: resolvedCtx?.business?.name || null,
      // ⚠️ `replicationHeadline`, NOT the scene path's `headlineInImage || overlayText`.
      // This branch returns long before overlayText is declared, so reading it here is a
      // TDZ error that takes out every replication. It is also the wrong string: this is
      // the headline THIS branch resolved and handed to buildReplicationInstruction, so
      // it is the one the gate should be checking actually landed.
      headline: replicationHeadline || null,
      meter: meterFor(ctx, "image"),
      renderArgs: {
      intent: "replicate",
      approvedPrompt: instruction,
      imageUrls: [referenceAdUrl, productCutout, logoUrl].filter(Boolean),
      ctx,
      model: ctx?.imageModel,
      // On exact replication the reference's text blocks ARE the layout being
      // kept, so the model must be one that renders legible in-image text.
      needsText: replicateExactly || undefined,
      ...(replicateExactly ? (referenceRatio ? { aspectRatio: referenceRatio } : {}) : { aspectRatio }),
      timeoutMs: CREATIVE_IMAGE_TIMEOUT_MS,
      maxRetries: CREATIVE_IMAGE_MAX_RETRIES,
      },
    });
    const [imageResult, generatedCopy] = await Promise.all([imagePromise, copyPromise]);
    return { imageResult, generatedCopy, instruction };
  }

  // Feed the product photo AS SHOT by default — background and all.
  //
  // This used to always run a birefnet cutout first, on the theory that an
  // isolated subject keeps the old setting from bleeding into the new ad. In
  // practice it costs more than it buys: a floating cutout gives the image model
  // no real light or contact to work from, so the result reads as a product
  // pasted onto a backdrop. The chat path has never cut anything out and it is
  // the one producing ads worth running, on the same model.
  //
  // CREATIVE_SEED_CUTOUT_ENABLED="true" restores the old behavior per-deploy if a
  // busy seed ever turns out to need it. Best-effort either way — a failed cutout
  // falls back to the original URL, so generation never blocks on it.
  const seedUrls = process.env.CREATIVE_SEED_CUTOUT_ENABLED === "true"
    ? await Promise.all(
        referenceUrls.map(async (url) => {
          const cut = await runRemoveBackground(url, { meter: meterFor(ctx, "image") });
          return cut || url;
        }),
      )
    : referenceUrls;

  // Resolve the copy context once — both the copy and the art-direction call
  // ground on the same brand/product facts. Kick off copy immediately so it runs
  // in parallel with the visual concept + image.
  const resolvedCtx = await ctxPromise;
  /**
   * ⚠️ CREATIVE V2 WRITES NO COPY HERE. The concept drafted the ad's copy and the box carries it
   * as agreed_copy, which replaces anything generated and drops every alternate (copyVariants),
   * so this call's only surviving field was the CTA — one Sonnet copy pass per ad paid for a
   * button, now set by the objective in code (objectiveCta). Owner call 2026-09-30.
   */
  const copyPromise = skipCopy || v2Route
    ? Promise.resolve(null)
    : generateSingleAd({
        ctx: resolvedCtx,
        angle,
        adIndex: Number.isInteger(adIndex) ? adIndex : 0,
        // directedHook was missing here — the main generate path, the one that
        // builds most ads. The cohort brief pass plans a distinct hook per ad and it
        // was being dropped on the floor; only the `angle.hook` fallback inside
        // buildAdPrompt kept cohort builds from re-inventing an opener each time.
        directedHook,
        // On a carousel this card argues its own beat. Without it every card was
        // written from the same angle and hook and came back a paraphrase of its
        // siblings — "$59/month. Agency-level AI." next to "Agency-level Meta AI
        // for $59/mo" next to "$59/month. Agency-level Meta AI."
        cardArgument,
        priorAdsInAngle,
      });

  /**
   * ⚠️ CREATIVE V2: THE CONCEPT ALREADY DREW THIS AD. Its picture, words and route were
   * written together and picked by the owner, so none of the direction below (technique,
   * register, frame division, art director) runs. A picture the owner described or asked to
   * copy, a video frame, or a carousel card stays on the old road.
   */
  if (v2Route) {
    const v2 = await renderV2Creative({
      ad: { ...angle, ...(agreedCopy && { headline: agreedCopy.headline, primary_text: agreedCopy.primary_text, description: agreedCopy.description }) },
      brand: { name: resolvedCtx?.business?.name || null, color: hexes(resolvedCtx?.brand?.visual?.colors)?.[0] || null, fonts: fontFamilies(resolvedCtx?.brand?.visual?.typography) },
      logoUrl: await resolveBrandLogoUrl(supabase, userId),
      productUrls: hasProductPhoto ? referenceUrls : [],
      facts: [resolvedCtx?.product?.price_display, (resolvedCtx?.product?.price_cents > 0 ? formatMoney(resolvedCtx.product.price_cents, resolvedCtx?.market?.currency || "USD", { precision: "auto" }) : null), resolvedCtx?.offer?.description],
      quotes: await loadCustomerQuotes(supabase, { userId }),
      ctx, aspectRatio, meter: meterFor(ctx, "image"),
      reference: referenceForCompare ? { url: referenceForCompare, mode: replicateExactly ? "exact" : "like" } : null,
    });
    if (v2.overflow?.length) {
      logEvent({ level: "warn", source: "creative_v2", eventType: "layout_overflow", message: "A designed ad still had text outside its box after one rewrite.", context: { adIndex, overflow: v2.overflow }, userId }).catch(() => {});
    }
    // The box's copy and button are its agreed_copy (ctaFor at bind); the objective's button is the fallback.
    return { imageResult: v2.imageResult, generatedCopy: { cta: objectiveCta(plan?.plan_data?.objective || plan?.objective) }, instruction: v2.instruction, technique: angle.design.format, directionSummary: angle.design.picture };
  }

  // DIRECTION. No LLM writes a scene here, on purpose (see angleDirection.js).
  // Two kinds of direction, treated differently:
  //   - The USER's own scene (scenePrompt) is a scene: honor it literally, the
  //     same way the chat path honors "coming out of a washing machine". A
  //     one-line human brief outperforms a written-out scene, so we don't
  //     elaborate on it.
  //   - Otherwise the direction is this ad's ANGLE plus ONE staging technique,
  //     assigned deterministically from ad_index. The image model designs the
  //     shot. Because no ad's brief mentions another ad, a set cannot converge —
  //     diversity comes from the rotation, not from asking a model to spread out.
  const userScene = typeof scenePrompt === "string" ? scenePrompt.trim() : "";
  const technique = techniqueFor(angle, adIndex);
  // ⚠️ A CAROUSEL'S CARD ROLE SURVIVES THE USER'S DIRECTION. These two answer
  // different questions — the direction is WHAT to shoot, cardScene is what THIS
  // card does in the set (hero → detail → in use) — and a user scene used to
  // replace the card role outright, so every card in the carousel got one
  // identical brief and the set collapsed into three near-copies of one picture.
  // Latent until a redraw was required to carry a direction; from then on it was
  // every carousel redraw. The direction leads, the card role narrows it.
  const directionParts = [
    userScene || buildAngleBrief({ angle, technique, replaces: directedReplaces }),
    cardScene || null,
  ].filter(Boolean);
  // A consistent-look note is the USER's style ask (e.g. "keep the bright
  // outdoor look"), so it rides along in both modes.
  if (styleNote) directionParts.push(`Keep this look consistent with the rest of the set: ${styleNote}.`);
  const direction = directionParts.join(" ");
  // HONEST FAILURE over a degraded ad: with no angle and no scene there is
  // nothing to argue, and a generic "product on a background" filler spends real
  // money. Leave the box open so the owner can retry. (Returns before any Fal
  // credits are burned.)
  if (!direction) {
    return { error: "no_direction" };
  }
  // On-image text is a COPY decision, made with the hook by the cohort brief pass
  // (directedOverlayText). An explicit headlineInImage (studio override) wins.
  const overlayText = suppressOverlayText ? null : (directedOverlayText || null);

  // NO auto style anchor. Blot only ever looks at images the USER provided: the
  // product photo (the seed) and, on the explicit "make an ad like this" path, a
  // reference the user pointed at (handled above). Auto-picking a "brand look"
  // image used to feed Blot's OWN prior generated ads back in (they save as
  // category "lifestyle", indistinguishable from a real brand photo), collapsing
  // every set to one aesthetic. The look now comes from the product + the
  // art-directed brief.
  // ART DIRECTOR FIRST. One call, seeing the real product photo, writes the whole
  // shot. Returns null on failure or timeout, in which case we fall straight
  // through to the template below — so this is additive, never a cliff.
  //
  // What this company sells decides which menu of shots the ad is drawn from, and
  // it must be resolved from the SAME two facts artDirectAd uses (industry + does a
  // product photo exist) so the register this ad is assigned is guaranteed to be on
  // the menu the model is shown.
  const businessType = resolveBusinessType({
    industry: resolvedCtx?.business?.industry || null,
    description: resolvedCtx?.business?.description || null,
    hasProductPhoto,
  });

  /**
   * ⚠️ MAY A SHOT CLAIM A HUMAN IS THIS BUSINESS? Resolved here, from the brand kit,
   * and passed to the register rotation so an unavailable shot is never ASSIGNED —
   * not stated as a rule the brief could compress away.
   *
   * Live 2026-08-15: an event-design studio with no founder photo was assigned "the
   * person" and the pipeline drew a woman in a venue doorway over "We set up. We
   * take down." She does not exist. The register already said "never invent a
   * founder" in plain words; that sentence lost to 2,800 words of brief. The
   * validity gate could not help either — the image is rendered perfectly, it is
   * the CLAIM that is false.
   *
   * Their own photo wins when they have one. Otherwise this is false until they
   * agree we may generate a person, and the chat side asks once when it matters.
   */
  const peopleSource = resolvePeopleSource({
    assets: resolvedCtx?.assets || [],
    adGuidance: resolvedCtx?.brand?.ad_guidance || null,
  });
  /**
   * ⚠️ AND THE SAME GATE FOR A CUSTOMER'S WORDS, for a stronger reason. The
   * testimonial static is a top-performing format in every source consulted, and
   * every one of them says specificity is what makes it work — which is precisely
   * what a model with no reviews in front of it invents. A fabricated owner
   * misrepresents the advertiser; a fabricated review misrepresents a CUSTOMER and
   * is a false endorsement. There is no consent branch: nobody can validly agree
   * to a made-up customer.
   *
   * The proof is resolved here and threaded BOTH ways — it closes the register
   * when there is nothing real to quote, and supplies the verbatim words when
   * there is, so the art director never has to compose one.
   */
  const reviewProof = resolveReviewProof({
    reviews: reviewsFromAnchors(resolvedCtx?.voice_anchors),
  });
  /**
   * ⚠️ THE THIRD GATE, AND THE CAMPAIGN PATH NEVER APPLIED IT. `allowProof` was resolved in
   * runBlot and in proposeAdScenes and fed only to the chat shot menu, so the art director
   * on THIS path was offered `proof on the wall` for every advertiser — including the ones
   * with nothing on file, which is most of them the first time. The register's own text
   * ("set ONLY the proof points given to you") then had nothing to point at, so the model
   * wrote a credential and the invented-figure stripper cut it back out.
   *
   * Threaded BOTH ways, exactly like the review proof above: `allowProof` closes the
   * register when there is nothing true to set, and `proofPoints` supplies the owner's own
   * words when there is.
   */
  const proofInventory = resolveProofInventory({
    adGuidance: resolvedCtx?.brand?.ad_guidance || null,
    reviews: reviewsFromAnchors(resolvedCtx?.voice_anchors),
  });
  /**
   * ⚠️ GATED ON THE PRINTABLE POINTS, NOT ON hasUsableProof — and the difference is a real
   * account shape, not a nicety. The inventory counts reviews ("3 customer review(s) on
   * file") so that a business with reviews still REACHES the proof shot in chat, where Blot
   * can ask about it. But printableProof drops that entry, because it is a fact about the
   * account rather than a line anyone would set in an ad. So an advertiser with reviews and
   * no owner-stated credential passes hasUsableProof with nothing printable behind it —
   * which is the "offered the shot, given no words" state this whole change exists to end,
   * surviving in one branch.
   *
   * hasUsableProof is left alone: shotMenu depends on its wider reading, and Blot offering
   * to go and GET a credential is the entire point of that menu.
   */
  const printableProofPoints = printableProof(proofInventory);
  const personOpts = {
    allowPersonIdentity: canDepictPerson(peopleSource),
    allowTestimonial: canQuoteCustomer(reviewProof),
    allowProof: printableProofPoints.length > 0,
    // ⚠️ AWARENESS NARROWS THE ROTATION and rides in the SAME opts object the menu
    // is built from, so the shot this ad is told to start from can never be one the
    // menu it is shown has sorted away as wrong for this reader.
    awareness: angle?.awareness || null,
  };

  // ⚠️ AN APPROVED SCENE SHORT-CIRCUITS THE ART DIRECTOR (issue #8).
  //
  // When the owner has already agreed this ad's picture, that text IS the prompt.
  // Re-running artDirectAd here would quietly discard what they approved and render
  // something else — the precise failure the gate exists to prevent, and it would be
  // invisible because the output is still a plausible ad.
  //
  // No fallback on purpose: if a box carries an approved scene we use it, and if it
  // doesn't the caller (build_campaign step 0) has already refused to get here.
  // A `null` here only happens on the paths that bypass the plan flow entirely.
  // Trimmed, not just truthy: a whitespace-only scene would short-circuit here and
  // then be rejected by renderCreative's gate, turning a malformed row into a failed
  // build instead of a normal art-directed one.
  // ⚠️ SIGN THE AD. Only alongside a product photo: with no photo the logo would be the
  // only image and this repo has the scar for that — the nearest url to hand got rendered
  // AS the product. Productless ads sign with the name as type instead.
  // ⚠️ THE REAL LOGO NOW SIGNS EVERY AD, NOT JUST ONES WITH A PRODUCT PHOTO. This
  // used to be `hasProductPhoto ? resolveBrandLogoUrl(...) : null`, so every
  // productless ad — which is EVERY ad for a software or service business — was
  // signed by the image model typesetting the company name from scratch. Nine live
  // Blot ads came back with the wordmark in a different weight, colour and shape
  // each time; none of them were the logo sitting in the brand kit.
  //
  // The old scar is real and is why the guard existed: with no product photo the
  // logo is the ONLY attached image, and the pipeline once rendered it AS the
  // product. What has changed is that [THE ADVERTISER'S MARK — SMALL] now states
  // the role outright ("the LAST image attached is this advertiser's own logo,
  // place it small in one corner"), and `soleImage` below closes the specific gap
  // that scar came from.
  const adLogoUrl = await resolveBrandLogoUrl(supabase, userId);
  const adBrandMark = resolvedCtx?.business?.name || adLogoUrl
    ? {
        name: resolvedCtx?.business?.name || null,
        hasArtwork: Boolean(adLogoUrl),
        // True when nothing else is attached, so the brief can say what the picture
        // is built from instead of leaving the model to infer it from the one image
        // it was handed.
        soleImage: Boolean(adLogoUrl) && !hasProductPhoto,
      }
    : null;

  const approvedText = typeof approvedScene?.scene === "string" ? approvedScene.scene.trim() : "";
  const artDirection = {
    // ⚠️ `products` is derived from the seed PHOTO, so on the productless path it is
    // EMPTY and this used to pass product:null — the art director was never told
    // what was being advertised, only the industry and an angle label. That is why a
    // productless ad could state its promise four different ways and never name the
    // company or say what it does. ctx.product carries the title + live description
    // whether or not anyone uploaded a picture, so fall back to it.
    //
    // ⚠️ THE PRICE RIDES ALONG EITHER WAY. `products[0]` is built from the photo and
    // has no price on it, so whenever a product HAD a picture it won this fallback
    // and the art director saw no figure at all — while being told to show the
    // advertiser's own numbers and nothing else. Merge it in rather than letting the
    // presence of a photo decide whether the price exists.
    product: products[0]
      ? { ...products[0], price_cents: resolvedCtx?.product?.price_cents ?? null }
      : resolvedCtx?.product || null,
    business: {
      // The advertiser's own name, which nothing here has ever passed. An ad that
      // cannot say whose ad it is has to earn recognition from the picture alone.
      name: resolvedCtx?.business?.name || null,
      industry: resolvedCtx?.business?.industry || null,
      audience: resolvedCtx?.business?.target_audience || null,
    },
    angle,
    // The currency any price in the frame is written in.
    currency: resolvedCtx?.market?.currency || "USD",
    offer: resolvedCtx?.offer?.description || null,
    headline: headlineInImage || overlayText || null,
    callouts: suppressOverlayText ? [] : directedCallouts,
    reassurance: suppressOverlayText ? null : directedReassurance,
    // The brand's own palette, type and photography style — already scraped
    // into the brand kit and, until now, never seen by the image prompt. This
    // is why ads inherited whatever beige room the model imagined instead of
    // the colours the brand actually uses.
    brand: resolvedCtx?.brand?.visual || null,
    // Their words are a lock, not a suggestion — same contract the faithful
    // template mode had, except the rest of the ad now gets designed instead
    // of rendered literally.
    userScene: userScene || null,
    brandMark: adBrandMark,
    // Carousel card role. It lives in `direction` too, but `direction` is only
    // read by the TEMPLATE fallback — so without this, every card in a carousel
    // was getting a byte-identical brief and coming back as the same shot N times.
    cardScene: cardScene || null,
    cardArgument: cardArgument || null,
    // On a redraw, the shot being replaced. Nothing else varies between two
    // runs of the same brief, so without this a redraw is the same idea
    // generated twice — three in a row came back as the same before/after.
    replacingDirection: replacingDirection || null,
    // The other ads in this set, as far as they've got. Best-effort by
    // nature: the boxes generate concurrently, so an early ad sees nothing.
    // That is why the rotation below exists rather than relying on this.
    siblingDirections: (siblingDirections || []).filter(Boolean).slice(0, 4),
    // This ad's slot in the spread. Deterministic, so it works even when
    // every box starts at once and there are no siblings to avoid yet.
    // A carousel card is one frame of ONE ad, so it takes its variety from
    // cardScene instead and must not be pushed onto a different register.
    //
    // businessType is load-bearing: the rotation has to come from the SAME menu
    // the brief hands the model. Without it every software ad was assigned an
    // ecommerce register ("problem moment", then "before / after") while being
    // shown the software menu — so the SaaS registers were live and unreachable,
    // and every set came back as the same two shots.
    assignedRegister: cardScene ? null : registerForAdIndex(adIndex, businessType, personOpts),
    // Known before ANY box generates, so this works under concurrency where
    // the sibling summaries do not.
    // NB: an explicit arrow, not a bare `.map(registerForAdIndex)` — map passes
    // the array index as the second argument, which would land there as the
    // business type.
    peerRegisters: cardScene
      ? []
      : [...new Set((peerAdIndexes || []).map((i) => registerForAdIndex(i, businessType, personOpts)))]
          .filter((r) => r !== registerForAdIndex(adIndex, businessType, personOpts)),
    productImageUrls: seedUrls,
    // ⚠️ THE FINISH ROTATES ON THIS AND IT WAS NOT BEING PASSED. Without it every ad
    // in a set art-directs at adIndex 0, so a four-ad build comes back as four
    // pictures lit exactly the same way — the monoculture the finish axis exists to
    // break, reintroduced by a missing argument. Same failure shape as the register
    // rotation before businessType was threaded through it.
    adIndex: Number.isInteger(adIndex) ? adIndex : 0,
    // Both halves of the testimonial gate: which registers are on the menu, and
    // the verbatim words for the one that quotes a customer.
    ...personOpts,
    reviewProof,
    // Both halves of the PROOF gate, same shape. `allowProof` rides in personOpts above so
    // the rotation and the menu filter identically; the words come through here.
    proofPoints: printableProofPoints,
  };
  let directed = approvedText
    ? { prompt: approvedText, summary: null }
    : await artDirectAd(artDirection);

  /**
   * ⚠️ ONE REDRAW FOR A FRAME THAT DOES NOT WORK ON A STRANGER: words only an insider reads,
   * an address that is not theirs, only a question, or nothing that says what is sold (see
   * pictureFaults). Kept only when it is better, so a worse redraw leaves the first standing.
   * Never on an approved scene, which is the owner's and not ours to redraw.
   */
  if (!approvedText && directed?.prompt) {
    const owned = [resolvedCtx?.product?.product_url, resolvedCtx?.business?.source_url].filter(Boolean);
    const terms = termsFromCreativeCtx(resolvedCtx);
    const faultsOf = (prompt) => pictureFaults({ prompt, overlay: artDirection.headline, owned, terms });
    const faults = faultsOf(directed.prompt);
    if (faults.length) {
      const retry = await artDirectAd({ ...artDirection, replacingDirection: directed.summary || null, replacingFaults: faults }).catch(() => null);
      const retryFaults = retry?.prompt ? faultsOf(retry.prompt) : null;
      const kept = retryFaults && retryFaults.length < faults.length;
      if (kept) directed = retry;
      logEvent({
        level: "info", source: "creative-generation", eventType: "art_director.redrawn_for_faults",
        message: kept ? "Frame redrawn and the redraw kept" : "Frame redrawn and the first kept",
        context: { plan_id: plan?.id || null, ad_index: adIndex ?? null, faults, retry_faults: retryFaults },
        userId,
      }).catch(() => {});
    }
  }

  // The art director failing is a QUALITY degrade, not an error: the ad still
  // builds, off the old template, and looks visibly plainer than its siblings.
  // Dogfooding a four-ad set, one ad came back templated and the only trace was
  // a console.warn nobody was watching — the shape of bug this build keeps
  // producing. Record it where it can be found after the fact.
  if (!directed?.prompt) {
    logEvent({
      level: "warn",
      source: "creative-generation",
      eventType: "art_director.fell_back_to_template",
      message: "Art director returned nothing, so this ad was built from the template",
      context: { plan_id: plan?.id || null, ad_index: adIndex ?? null, has_user_scene: !!userScene },
      userId,
    }).catch(() => {});
  }

  // ⚠️ THE FALLBACK CARRIES THE BRAND, OR IT INVENTS ONE. buildAdInstruction
  // takes no brand argument — no palette, no logo instruction, no
  // advertiser's-own rule — while the logo IMAGE is still attached downstream
  // (BRAND_BEARING_INTENTS). Handed a logo and told nothing about it, the model
  // draws its own. Dogfooded 2026-08-17: a Blot card whose art director failed
  // came back navy and red instead of violet and coral, wearing a fabricated BLOT
  // wordmark twice and captioned "The simple future of e-commerce". The three
  // cards beside it were fine, because their art director calls succeeded — which
  // is exactly why this went unseen. Nothing about it is carousel-specific.
  const instruction = directed?.prompt || [buildAdInstruction({
    prompt: direction,
    products,
    // Who the ad is for — keeps a pet brand's scene from being staged with a
    // human (the "crying baby on a dog pee pad" bug) regardless of how the
    // product description happens to be written.
    business: {
      industry: resolvedCtx?.business?.industry || null,
      audience: resolvedCtx?.business?.target_audience || null,
    },
    // Explicit override first, else the cohort brief's decision (may be null).
    headline: headlineInImage || overlayText || null,
    // The user's scene is honored literally; an angle brief is a starting point
    // the image model is meant to design from.
    mode: userScene ? "faithful" : "direct",
    // WHERE that headline sits, rotated on ad_index so consecutive ads in a
    // cohort get structurally different chrome. buildAdInstruction ignores it
    // unless there IS a headline and the mode is "direct", so a text-free ad and
    // every user-scene generation are unaffected.
    layout: layoutForAdIndex(adIndex),
    // Suppressed alongside the overlay text — callouts are on-image words too, and
    // a caller that asked for a clean image must not get labels stamped on it.
    callouts: suppressOverlayText ? [] : directedCallouts,
  }), brandIdentityTail({
    brand: resolvedCtx?.brand || null,
    hasLogo: !!adLogoUrl,
  })].filter(Boolean).join(" ");

  // With seed pixels this is image-to-image around a locked product; with none
  // the same instruction is rendered from scratch. renderCreative picks the op
  // from whether any references were supplied, so the two branches that used to
  // live here are now one call with identical timeouts, retries and metering.
  /**
   * ⚠️ AN APPROVED SCENE IS THE AUTHORITY ON ITS OWN WORDS, and checking it against
   * a different string bought a reroll that could never succeed.
   *
   * Two independent passes write on-image text onto the same box: the owner
   * approves `approved_scene` during planning, and the cohort brief later writes
   * `overlay_text`. When a scene is approved it BECOMES the prompt (see the
   * short-circuit above), so the words rendered are the scene's — but the gate was
   * still handed overlayText, and the two disagree often.
   *
   * Live 2026-08-16 on a three-ad Blot campaign, both misses on one build:
   *   required "Your brand. Remembered."  → rendered "Blot remembers your brand"
   *   required "$3,000/mo → one chat"     → rendered "Fire your Meta ads agency"
   * Two rerolls on three ads — 67% against a 22% measured baseline — and neither
   * could ever pass, because the string the gate wanted was not in the prompt it
   * was rendering from. The most expensive defect found all day.
   *
   * On this path there is no independently-required headline: the approved prompt
   * IS the specification. So the headline check stands down and every
   * rendering-defect check stays exactly as it was (inspectAdImage answers TRUE for
   * headline_present when none was required). Only the guaranteed-false check goes.
   *
   * ⚠️ NOT "make the copy pass follow the scene" — that is the deeper fix and it
   * belongs where overlay_text is decided, not here. Doing it silently in the
   * renderer would change what Meta receives as the ad's headline field, which is a
   * different decision than what gets drawn in the picture.
   */
  /**
   * ⚠️ AN APPROVED SCENE NOW CARRIES ITS OWN WORDS, SO THE CHECK COMES BACK ON.
   *
   * The paragraph above is still right about 2026-08-16: the gate was handed `overlayText`,
   * written by a DIFFERENT pass, and demanded a string the prompt had never been told to
   * set — a reroll that could not pass. `on_image_text` is not that string. It is the same
   * draft the prompt was written from (draftCreatives hands the line to artDirectAd as the
   * headline, and artDirectAd's own repair line puts it into the prompt), so requiring it
   * asks for exactly what the instruction already says.
   *
   * Standing the check down entirely cost what it was always going to cost. Live
   * 2026-09-22, two of six ads across two accounts shipped with the approved words broken
   * in the frame: "STILL" set as "ST IL L", and "Most winners die in 3-4 weeks" rendered
   * with the "in" missing. The owner approved a line, paid for a picture, and got a
   * different line — with the one check that reads the words switched off.
   *
   * Absent (an older box, or a set with no drafted line) it stands down exactly as before.
   */
  const gateHeadline = approvedScene?.on_image_text?.trim()
    || (approvedText ? null : (headlineInImage || overlayText || null));

  const imagePromise = renderCreativeChecked({
    advertiser: resolvedCtx?.business?.name || null,
    headline: gateHeadline,
    meter: meterFor(ctx, "image"),
    renderArgs: {
    intent: "scene",
    approvedPrompt: instruction,
    // The logo rides LAST so the brief's ordinal ("the LAST image is the logo") holds.
    // On a productless ad it rides ALONE, which is the whole point: the advertiser's
    // real mark signs the ad instead of the model drawing letters it has never seen.
    imageUrls: (hasProductPhoto ? [...seedUrls, adLogoUrl] : [adLogoUrl]).filter(Boolean),
    ctx,
    model: ctx?.imageModel,
    aspectRatio,
    needsText: hasProductPhoto
      ? undefined
      : Boolean(directedOverlayText && !suppressOverlayText),
    timeoutMs: CREATIVE_IMAGE_TIMEOUT_MS,
    maxRetries: CREATIVE_IMAGE_MAX_RETRIES,
    },
  });

  const [imageResult, generatedCopy] = await Promise.all([imagePromise, copyPromise]);
  // imageResult carries { ok, url, width, height } — the dims flow onto the
  // creative card so the saved 1:1 asset records its native resolution. The
  // 4:5 / 9:16 variants are produced later by reframing this approved image
  // (see the use-creative route), so no seed needs to ride along here.
  // `instruction` is the EXACT text the image model got; callers persist it on
  // the asset so the owner can read why an ad looks the way it does.
  // directionSummary rides back so the SET can accumulate it. The art director
  // has always returned it, described in its own schema as "so the NEXT ad can
  // avoid repeating any of them", and until now every caller dropped it on the
  // floor — the one signal built for spreading a set, computed and discarded.
  return {
    imageResult,
    generatedCopy,
    instruction,
    technique: technique.id,
    directionSummary: directed?.summary || null,
  };
}
