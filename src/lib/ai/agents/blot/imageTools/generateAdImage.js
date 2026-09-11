/**
 * Shared ad-image generation — the core of generate_ad, factored out so
 * propose_creative can generate the same way and surface the result directly on
 * the creative approval card (no separate "save" image card).
 *
 * Places one or more product images into a generated scene (nano-banana keeps each
 * product unchanged). Persists the result via emitGeneratedImage and returns the
 * envelope entry ({ id, url, ... }).
 */

import { renderCreative } from "@/lib/ads/creative/renderCreative";
import { renderCreativeChecked } from "@/lib/ai/agents/blot/creativePhase/generation/renderCreativeChecked";
import { buildAdInstruction } from "@/lib/ads/creative/buildAdInstruction";
import { fetchProductGrounding, resolveProductIdByName } from "@/lib/ai/shared/productImages";
import { artDirectAd } from "@/lib/ai/agents/blot/creativePhase/generation/artDirectAd";
import { registerForAdIndex } from "@/lib/ai/agents/blot/creativePhase/generation/buildArtDirectorPrompt";
import { resolveBusinessType } from "@/lib/ai/agents/blot/creativePhase/generation/businessTypeRegisters";
import { resolveProofInventory, printableProof } from "@/lib/ads/creative/proofInventory";
import { startImageProgress } from "./imageProgress";
import { frameShapeFor } from "@/lib/ads/creative/aspectRatio";
import { resolveBrandLogoUrl, resolveBrandLogoAssetId } from "@/lib/ads/creative/resolveBrandLogo";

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
 * @param {string|null} [args.reassurance] — the fine-print fact that removes the last objection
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
  reassurance = null,
  offer = null,
  avoid = [],
  // Which ad in a run this is. Only used to rotate the visual register so two
  // ads asked for back to back don't come back as the same shot.
  adIndex = 0,
  // A product NAME in the user's words, when no id was resolvable. See below.
  productName = null,
  // ⚠️ `finish` REMOVED 2026-09-08. It existed for the Creative Studio's dropdown, which is
  // deleted; the chat tool never passed it, so it was always null and the override branch it
  // fed was unreachable. The art director picks the light from a menu now.
  /**
   * ⚠️ THE SHAPE OF THE FRAME. One of CREATIVE_ASPECTS ("1:1" / "4:5" / "9:16"), or
   * null to let the model follow its source.
   *
   * It has to reach TWO places or it half-works: renderCreative renders at it, and
   * the art director has to COMPOSE for it. Passing only the first is how a video
   * seed once got a scene written for "the square frame" and came back 716x1284
   * with dead space top and bottom — see buildArtDirectorPrompt's frameShape note.
   *
   * ⚠️ NULL IS "FOLLOW THE SOURCE", NOT "ANY SHAPE IS FINE". The clamp lives one level
   * up, in generate_ad, which narrows it to AD_IMAGE_ASPECTS (1:1 / 4:5) before it ever
   * reaches here — a still that follows its source photo comes back at whatever the
   * photographer used, and Meta crops that into the feed. It stays open in THIS
   * signature so the decision is made where the caller's intent is known: a video seed
   * legitimately wants 9:16, and a future batch caller may want to follow a reference.
   * Whoever adds one owns saying which shape they mean.
   */
  aspectRatio = null,
  /**
   * This generation is one of several the same turn asked for, so the batch owns the
   * progress checklist and this render must not start one of its own — N two-row
   * lists race for the one slot the client renders. See claimBatchRow.
   */
  inBatch = false,
  // Whether the advertiser's logo artwork goes into the frame. Defaults true so
  // every existing caller is untouched; the Creative Studio lets the user say no,
  // which is a real preference — plenty of good ads carry no mark at all.
  useLogo = true,
  /**
   * ⚠️ A LOOK REFERENCE, AND IT IS NOT A PRODUCT IMAGE. It goes to the art director
   * (which can see it) and NOT to renderCreative, so what reaches the image model is
   * this model's DESCRIPTION of what it liked rather than the picture itself.
   *
   * That split is the whole point. Passed as a product image it would be an identity
   * lock, because generateAdImage pairs urls to product ids BY INDEX — the reference
   * would replace the product's own photo while keeping its name. Passed as a second
   * render input it would be collaged in. Passed here, it moves the light and the
   * styling and nothing else.
   */
  styleReferenceUrl = null,
  /**
   * ⚠️ A FINISHED PICTURE OF THE OWNER'S THAT GOES **ON A SCREEN** IN THE FRAME — the third
   * role an attached image can play, and the one there was no slot for.
   *
   * Unlike `productImageUrls` it is not the subject and is not identity-locked as the thing
   * being sold. Unlike `styleReferenceUrl` it DOES reach the image model, as real pixels, so
   * what appears on the phone is the owner's actual creative rather than a redrawing of it.
   *
   * Why it had to be its own input rather than an extra product image: generate_ad's schema
   * says outright that anything in product_image_urls "is treated as the product itself and
   * gets rendered as the product", which is exactly the wrong answer for a screenshot, and
   * the flag also decides business type, the opening paragraph and the identity lock.
   */
  screenImageUrl = null,
}) {
  // Tells the defect screen the frame was MEANT to be wordless, so text appearing
  // in it counts as a defect rather than as content.
  const textless = !(overlayText || reassurance || (callouts || []).length);


  // Iterate the UNION of urls and ids, so a call that names only a catalog product
  // still resolves its real photo. Callers that can't reach a product's image URL
  // (the pinned campaign chat can't — consult_product_catalog reports has_image but
  // never the URL) would otherwise have to scavenge some other URL, and the nearest
  // one to hand is the brand logo. That shipped a logo printed on a blanket instead
  // of the product.
  // A name the user typed in prose resolves here rather than coming back as "type @ to
  // pick the product" — the answer is in their own catalog and they already said it.
  const effectiveProductImageUrls = productImageUrls || [];
  const namedId = (productIds || []).length || effectiveProductImageUrls.length
    ? null
    : await resolveProductIdByName(context.supabase, context.userId, productName);
  const effectiveProductIds = (productIds || []).length
    ? productIds
    : (namedId ? [namedId] : []);

  // A name that matched nothing, or matched two products, must NOT fall through to a
  // productless ad — that would quietly build the wrong thing and look like it worked.
  // This is the one case where asking is right, because the ambiguity is real.
  if (productName && !namedId && effectiveProductIds.length === 0 && !effectiveProductImageUrls.length) {
    return {
      ok: false,
      error: `Couldn't pin down "${productName}" in the catalog.`,
      suggestion:
        "Either no product matches that name or more than one does. Ask the user which one "
        + "they mean, listing the close matches from consult_product_catalog so they can "
        + "just say the name rather than hunting for a chip.",
    };
  }
  const slots = Math.max(effectiveProductImageUrls.length, effectiveProductIds.length);
  const rawProducts = await Promise.all(
    Array.from({ length: slots }, async (_, i) => {
      const url = effectiveProductImageUrls[i] || null;
      const product = await fetchProductGrounding(context.supabase, context.userId, effectiveProductIds?.[i]);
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
  // ⚠️ THE LOGO IS NOT THE PRODUCT. Blot offered "the Blot logo" as the anchor image for
  // a SaaS ad and passed it here; the image model did exactly what a product reference
  // means and built packaging around it, so a software subscription shipped as a
  // cardboard box full of cables. This tool's description already forbids it and that
  // was not enough, so the mark is filtered out here and the ad falls back to the
  // productless path — which is a first-class path, not a degradation.
  const logoAssetId = await resolveBrandLogoAssetId(context.supabase, context.userId);
  const isTheLogo = (url) =>
    Boolean(logoAssetId && typeof url === "string" && url.includes(logoAssetId));
  // Stripped from `products` itself, not just from the url list — the art director reads
  // products[0] as "the thing being advertised", so filtering only the references would
  // still hand it the mark and ask it to build a shot around it.
  const products = rawProducts
    .map((p) => (isTheLogo(p.url) ? { ...p, url: null } : p))
    .filter((p) => p.url || p.title || p.description);
  const referenceUrls = products.map((p) => p.url).filter(Boolean);
  const hasProductPhoto = referenceUrls.length > 0;

  const business = {
    // Whose ad this is. Without it the art director can only describe a frame that
    // would suit any company in the category — which is exactly how ads came back
    // stating a promise without ever showing what was being sold.
    name: context?.brandKit?.business_name || null,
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
  // ⚠️ ONLY ALONGSIDE A PRODUCT PHOTO. With a photo the model already has a
  // "keep this exactly" reference and handles a second one fine. With NO photo the logo
  // would be the ONLY image, and this repo has the scar for that: the nearest url to
  // hand got rendered AS the product. Productless ads sign with the NAME as type instead,
  // which nano-banana renders well and cannot mistake for a subject.
  // Resolved once, for both the brief and the render.
  /**
   * ⚠️ `useLogo: false` DROPS THE ARTWORK, NOT THE BRAND. The name still reaches
   * brandMark below, so the ad can still sign itself as type — which is exactly what
   * a productless ad already does. Dropping the name too would produce the
   * "advertiser unidentifiable" defect inspectAdImage screens for.
   */
  /**
   * ⚠️ A SCREEN PICTURE ALSO CLOSES THE SCAR THAT GATES THE LOGO. The condition here was
   * `hasProductPhoto` because with no product photo the logo would be the ONLY attachment,
   * and this pipeline once rendered the lone attachment AS the product. A screen picture is
   * a second attachment with a role of its own, so the logo is no longer alone and the scar
   * does not apply — which matters, because the accounts that will use a screen picture are
   * software and service ones, exactly the accounts that have no product photo and were
   * therefore signing themselves with typeset text instead of their real mark.
   */
  const hasScreenImage = Boolean(screenImageUrl);
  const logoUrl = (hasProductPhoto || hasScreenImage) && useLogo
    ? await resolveBrandLogoUrl(context.supabase, context.userId)
    : null;
  const brandMark = business.name || logoUrl
    ? { name: business.name || null, hasArtwork: Boolean(logoUrl) }
    : null;

  /**
   * ⚠️ THE CHAT DOOR APPLIED NO EVIDENCE GATE AT ALL, and that is wider than it looks.
   *
   * The campaign path resolves three gates before art-directing — may we depict a person as
   * this business, may we quote a customer, may we assert a credential — and this path
   * resolved none, so every gated register was live for every advertiser who reached the
   * image tools through chat. "Generate an ad" on the home screen is a primary entry point.
   *
   * The proof gate is closed here because it costs nothing: proof points live on
   * ad_guidance, which the brand kit already carries, so there is no extra query. The person
   * and testimonial gates need an assets lookup and voice_anchors respectively and are NOT
   * closed by this change — they remain open on this path, which is a real hole and a
   * separate piece of work.
   */
  const proofInventory = resolveProofInventory({
    adGuidance: context?.brandKit?.ad_guidance || null,
  });
  // ⚠️ The PRINTABLE points decide it, not hasUsableProof — see the note in
  // generateOneCreative. A register with nothing to set is the failure being closed here,
  // so the flag has to mean "there are words for it", not "something exists somewhere".
  const printableProofPoints = printableProof(proofInventory);
  const allowProof = printableProofPoints.length > 0;

  /**
   * ⚠️ THE CHECKLIST STARTS HERE, NOT AT THE RENDER, because the art director is 5-15s
   * of the wait and used to happen with nothing on screen at all. The owner watched a
   * frozen "Designing your ad..." header, then a checklist appeared and started
   * counting from a zero that was already fifteen seconds old.
   *
   * Held OPEN across renderCreativeChecked, which appends its own rows (the inspection,
   * and a redraw when one is needed) rather than starting a second list. One job, one
   * list — see renderCreativeChecked's header for the double-pass this replaced.
   */
  const progress = inBatch
    ? null
    : startImageProgress(context, ["Writing the shot", "Drawing your ad"]);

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
    reassurance: reassurance || null,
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
    // Their own art direction, and only theirs — it is a LOCK.
    userScene: scene || null,
    // The deterministic spread the campaign path has always used and this one
    // never did. siblingDirections only helps when a previous ad already came
    // back, so a chat user asking for two ads in a row — and every productless
    // ad, where the model has no photo anchoring it to something specific — got
    // the same register twice. It is a STARTING POINT, not a lock; the art
    // director can leave it.
    //
    // Typed by what this company sells, so a software ad rotates through the
    // software shots rather than being told to start from "problem moment" — an
    // ecommerce register that never appears on the menu it is shown.
    // ⚠️ AWARENESS NARROWS THE ROTATION. Without it the modulo can start a cold
    // ad from a shot built for someone ready to buy — a decision nobody made.
    // ⚠️ allowProof RIDES IN THE ROTATION OPTS TOO, or the two disagree: the menu would drop
    // the proof shots and the rotation would still hand one of them to this ad as its
    // starting point — the same class of bug that had SaaS sets assigned ecommerce registers.
    assignedRegister: registerForAdIndex(
      adIndex,
      resolveBusinessType({ industry: business.industry, description: business.description, hasProductPhoto }),
      { awareness: angle?.awareness || null, allowProof },
    ),
    allowProof,
    proofPoints: printableProofPoints,
    productImageUrls: referenceUrls,
    // The art director SEES it too, not just the renderer: it has to compose a shot with a
    // screen in it that suits this particular picture, and it cannot do that from a flag.
    screenImageUrl,
    styleReferenceUrl,
    brandMark,
    adIndex,
    // The art director composes for the shape the render will actually produce.
    frameShape: frameShapeFor(aspectRatio),
  });

  const instruction = directed?.prompt || buildAdInstruction({
    // The template has no concept of an angle, so give it the next best thing to
    // draw toward rather than an empty string.
    prompt: scene || angle?.hook || angle?.label || "",
    products,
    headline: overlayText || null,
    business,
  });

  // The t2i / i2i branch is no longer here: renderCreative picks it from whether
  // any reference images were supplied, which is the same rule resolveImageModel
  // already applies at the model layer. needsText stays a HARD capability — a
  // productless ad leans on its overlay far more than a product shot does.
  /**
   * ⚠️ THE VALIDITY GATE COVERED THE CAMPAIGN BUILD AND NOT THIS DOOR. Found by
   * running the live product on 2026-08-16: all four chat image tools called
   * renderCreative directly, so only generateOneCreative was ever checked — and
   * "Generate an ad" on the home screen is one of the primary entry points. A
   * replication shipped with its headline rendered TWICE, top and inside the card,
   * which is the plainest duplicated_text there is and would have been caught on
   * the campaign path.
   *
   * The harness could not have found this. It exercises generateOneCreative; this
   * is a different door into the same renderer, and a guard wired per-call-site
   * rather than inside renderCreative will keep growing holes like this one.
   */
  // The shot is written; the drawing starts. Moving the cursor here rather than
  // inside renderCreativeChecked keeps the art director's real duration on its own
  // row instead of folded into the render's.
  progress?.next();

  const result = await renderCreativeChecked({
    advertiser: business?.name || null,
    headline: overlayText || null,
    // An ad asked for wordless is the one case where text in the frame IS the defect.
    // Nothing checked for it, so "no text images" could be honoured in the brief and
    // then undone by any tail that mentioned text, with no gate downstream to notice.
    textless,
    // ⚠️ ONE IMAGE, BECAUSE SOMEBODY IS WAITING ON IT. A reroll here costs a
    // vision call and a second full render on the slowest step in the product,
    // and the measurement says it was buying nothing: 13 rerolls in 30 days, none
    // of them carrying a correction. The campaign build still checks — no one is
    // watching that. Owner's call 2026-09-11, see renderCreativeChecked's header.
    enabled: false,
    meter: context?.meter,
    // Already running, and already showing this ad's row. renderCreativeChecked appends
    // its inspection (and a redraw, if one is needed) to THIS list.
    progress,
    renderArgs: {
    intent: "ad",
    approvedPrompt: instruction,
    // Omitted (null) keeps the old behavior exactly: the model follows its source.
    ...(aspectRatio ? { aspectRatio } : {}),
    // The logo rides LAST so the brief's ordinal ("the LAST image is the logo") holds. The
    // screen picture sits between the product and the mark, and claims itself by ROLE rather
    // than by position, so inserting it cannot disturb that one ordinal.
    // ⚠️ The old form was `hasProductPhoto ? [...referenceUrls, logoUrl] : []`, and the
    // ternary was already redundant: with no product photo referenceUrls is empty AND logoUrl
    // was null, so both arms produced []. Dropping it changes nothing for existing callers and
    // lets a screen picture reach the model on the productless path, which is the whole point.
    imageUrls: [...referenceUrls, screenImageUrl, logoUrl].filter(Boolean),
    // ⚠️ KEYED ON WHETHER ANY REAL PIXELS ARE GOING IN, not on the product photo. needsText is
    // a hard model capability for the text-to-image path, where the overlay is all the ad has;
    // an image-to-image render is a different branch and has never needed it. A screen picture
    // makes this i2i just as a product photo does.
    needsText: (hasProductPhoto || hasScreenImage)
      ? undefined
      : Boolean(overlayText || reassurance || (callouts || []).length),
    model: context?.imageModel,
    ctx: context,
    // The list is driven from above (or, in a batch, by the batch's shared row), so
    // this render never starts one of its own.
    progressLabels: null,
    errorCopy: { error: "Couldn't design that ad image." },
    destination: {
      kind: "chat",
      derivationType: "generated",
      // What this ad is, for the library. The angle names it better than a scene
      // fragment does, and there often is no scene.
      prompt: scene || angle?.label || "",
      sourceImageUrl: referenceUrls[0] || null,
    },
    },
  });
  if (!result.ok) {
    return { ok: false, error: result.error, suggestion: result.suggestion };
  }
  return { ok: true, entry: result.entry };
}
