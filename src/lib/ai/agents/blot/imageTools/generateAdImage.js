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
import { SAVE_IMAGE_STEP } from "./imageProgress";
import { resolveBrandLogoUrl, resolveBrandLogoAssetId } from "@/lib/ads/creative/resolveBrandLogo";
import {
  draftId,
  readChatDrafts,
  pickChatDraft,
  pendingChatDrafts,
  persistChatDrafts,
} from "@/lib/ads/creative/chatPromptDrafts";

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
  // ⚠️ THE GATE (issue #8). Absent → this DRAFTS and renders nothing. Present and
  // matching a stored draft → renders that exact text. See chatPromptDrafts.js.
  draftId: draftIdArg = null,
  // What the user asked to change about a draft they have already seen, in their words.
  // The only thing that re-drafts while one is pending — see the guard below.
  changes = null,
  // A product NAME in the user's words, when no id was resolvable. See below.
  productName = null,
  // ⚠️ THIS AD IS NOT FOR THE ACCOUNT'S OWN BRAND. Live 2026-08-18: the owner attached a
  // photo of someone else's clothing, said "this product is not my brand so don't use my
  // brandkit", and got back a fake storefront — their own wordmark in a nav bar AND in the
  // corner, over an opening lock reading "keep an interface ... its own text ... exactly as
  // shown". Every creative input here is keyed off the account, and the account's industry
  // is "Technology & SaaS", so the highest-weight sentence of a fashion prompt told the
  // image model its subject was software with text to preserve. It duly drew one.
  //
  // The instruction was in plain English and there was no parameter for it to land on, which
  // is the actual bug: an account identity applied to an ad that is not the account's.
  //
  // Set, this withholds the account from the whole chain — no name, no industry (so the
  // subject vocabulary falls back to what a reference photo implies rather than to what THIS
  // business sells), no palette, no mark, and no advertiser for the defect screen to insist
  // the frame be branded with.
  forAnotherBrand = false,
}) {
  // The gate needs somewhere durable to park the draft. Every chat caller has a
  // conversation; a caller without one is not a chat turn and has no owner reading
  // along, so there is nothing to gate.
  const gateOn = Boolean(context?.conversationId);

  // ⚠️ THE APPROVED DRAFT IS LOADED HERE BUT RENDERED AT THE BOTTOM, with the product
  // images resolved exactly as an ungated call resolves them. Returning early with the
  // stored prompt and no images looked tidier and was wrong: the approved text says
  // "keep the product shown in the provided image exactly as it is", so sending it with
  // no image is an instruction about nothing, and a model told to preserve a product it
  // cannot see invents one. Same trap as the productless identity lock.
  const storedDraft = gateOn && draftIdArg
    ? pickChatDraft(readChatDrafts(context.conversation), draftIdArg)
    : null;
  if (gateOn && draftIdArg && !storedDraft) {
    return {
      ok: false,
      error: `No saved image prompt with id "${draftIdArg}".`,
      suggestion:
        "Do not invent a draft_id. Call generate_ad again with no draft_id to write a "
        + "fresh prompt, show it to the user, and use the id it hands back.",
    };
  }

  // ⚠️ BOTH OF THESE HAVE TO SURVIVE THE APPROVAL TURN, which is told to pass "draft_id and
  // nothing else". Read off the draft when rendering one: the arguments that decided them
  // were passed to the DRAFTING call and are not in hand here. Without that, an approved
  // wordless ad for someone else's product renders with this account's logo attached as a
  // last image and its text check switched off.
  const notOurs = Boolean(forAnotherBrand || storedDraft?.for_another_brand);
  const textless = storedDraft
    ? Boolean(storedDraft.textless)
    : !(overlayText || cta || (callouts || []).length);

  // ⚠️⚠️ THE RE-DRAFT GUARD, IN THE TOOL. The [IMAGE PROMPTS AWAITING] block tells Blot
  // to answer a "go" with the draft_id, and dogfooding showed it ignoring that and
  // calling in clean instead: two unrendered drafts on one conversation, the owner
  // reading the same concept described twice and never getting a picture. The campaign
  // path learned this exact lesson — a prompt is not a guard, the guard has to be here.
  //
  // So a plain call while a draft is pending hands that draft straight back: no
  // art-director call, no new row, nothing for the owner to re-read. Only an explicit
  // `changes` re-drafts, which is the same shape as `revise` on the campaign beat.
  const pendingLatest = gateOn && !draftIdArg
    ? pendingChatDrafts(readChatDrafts(context.conversation)).at(-1) || null
    : null;
  if (gateOn && !draftIdArg && !changes) {
    if (pendingLatest) {
      const latest = pendingLatest;
      return {
        ok: true,
        awaiting: "user_confirmation",
        draft_id: latest.id,
        already_drafted: true,
        // ⚠️ NO `one_line` HERE — deliberately, and this is the fix for the repetition.
        //
        // This handback used to carry the shot's summary while its instructions said "Do
        // NOT describe it to them again". Handing the model the description and telling
        // it not to describe is a contradiction, and it resolved it toward the material
        // it was given: live 2026-08-13, "Generate it." was answered by re-describing the
        // same shot in slightly different words and asking for approval a second time.
        // The first-draft return below still carries `one_line`, because THAT is the turn
        // where describing it is the whole job. With nothing describable in hand there is
        // nothing to repeat, so the model does the one thing left — render or revise.
        say_to_user:
          "This picture was ALREADY drafted and shown to the user, and nothing new was "
          + "written. Do NOT describe it to them again. If their last message MEANS yes "
          + "— any wording: \"go\", \"generate it\", \"yes please\", \"render it now\", a bare "
          + "\"yes\" — "
          + `call generate_ad again with draft_id "${latest.id}" `
          + "and nothing else. Read what they meant, not which words they used; never ask "
          + "them to say it again some other way. If they asked for a change, call generate_ad again with "
          + "`changes` describing it in their words. If they said something else, answer it.",
      };
    }
  }

  // Iterate the UNION of urls and ids, so a call that names only a catalog product
  // still resolves its real photo. Callers that can't reach a product's image URL
  // (the pinned campaign chat can't — consult_product_catalog reports has_image but
  // never the URL) would otherwise have to scavenge some other URL, and the nearest
  // one to hand is the brand logo. That shipped a logo printed on a blanket instead
  // of the product.
  // An approved render is told to arrive with draft_id and nothing else, so the ids come
  // off the draft itself when the call does not repeat them.
  // A name the user typed in prose resolves here rather than coming back as "type @ to
  // pick the product" — the answer is in their own catalog and they already said it.
  // An approved render arrives with draft_id and nothing else, so BOTH ways of naming
  // the subject come off the draft when the call does not repeat them — the catalog ids
  // and the attachment the owner dropped in. See normalizeDraft for why the second one
  // is a url rather than an id.
  const effectiveProductImageUrls = (productImageUrls || []).length
    ? productImageUrls
    : (storedDraft?.product_image_urls || []);
  const namedId = (productIds || []).length || effectiveProductImageUrls.length
    ? null
    : await resolveProductIdByName(context.supabase, context.userId, productName);
  const effectiveProductIds = (productIds || []).length
    ? productIds
    : (storedDraft?.product_ids || (namedId ? [namedId] : []));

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

  // ⚠️ WITHHELD WHOLESALE FOR SOMEONE ELSE'S AD, not softened. Nulling the name alone
  // would leave `industry` picking the subject vocabulary and the register menu, and
  // industry is the field that produced the fake storefront. An ad that is not this
  // account's gets NOTHING from this account — the reference photo is the only ground
  // truth there is, and resolveBusinessType already knows what to do with a photo and
  // no industry text.
  const business = {
    // Whose ad this is. Without it the art director can only describe a frame that
    // would suit any company in the category — which is exactly how ads came back
    // stating a promise without ever showing what was being sold.
    name: notOurs ? null : context?.brandKit?.business_name || null,
    // Same who-is-this-for grounding the campaign path gets, so a chat ad can't
    // stage the wrong species either.
    industry: notOurs ? null : context?.brandKit?.industry || null,
    audience: notOurs ? null : context?.brandKit?.target_audience || null,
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
  // Resolved once, for both the brief and the render. An approved draft skips the brief
  // (its words are already agreed) but STILL needs the artwork, or the approved text would
  // name a last image that never arrives.
  const logoUrl = hasProductPhoto && !notOurs
    ? await resolveBrandLogoUrl(context.supabase, context.userId)
    : null;
  const brandMark = !storedDraft && (business.name || logoUrl)
    ? { name: business.name || null, hasArtwork: Boolean(logoUrl) }
    : null;

  // Skipped entirely when rendering an approved draft: re-art-directing would write a
  // different shot than the one the owner read, and charge an LLM call to do it.
  const directed = storedDraft ? null : await artDirectAd({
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
    brand: notOurs ? null : brandVisual(context?.brandKit),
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
    // Their own art direction, plus whatever they asked to change about the draft they
    // just read. Both are the user's words, so both are locks.
    userScene: [scene, changes].filter(Boolean).join(". ") || null,
    // The shot being replaced — the strongest anti-repetition signal there is. Without
    // it a revision re-runs an identical brief and hands back the same picture, and the
    // user reads their own request being ignored.
    replacingDirection: changes ? pendingLatest?.prompt || null : null,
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
    assignedRegister: registerForAdIndex(
      adIndex,
      resolveBusinessType({ industry: business.industry, description: business.description, hasProductPhoto }),
    ),
    productImageUrls: referenceUrls,
    brandMark,
  });

  const instruction = storedDraft?.prompt || directed?.prompt || buildAdInstruction({
    // The template has no concept of an angle, so give it the next best thing to
    // draw toward rather than an empty string.
    prompt: scene || angle?.hook || angle?.label || "",
    products,
    headline: overlayText || null,
    business,
  });

  // ⚠️ THE GATE. Nothing is rendered and no credit is spent on a first call: the
  // prompt goes back as a DRAFT for the owner to read. Chat used to generate straight
  // off the model's own words, so the first time the owner saw the decision was after
  // it had been paid for — while the campaign path, one door over, had been asking
  // permission for every ad. The two behaving differently in public is the bug.
  //
  // A whole-hearted "go" comes back as a second call carrying the draft_id, which
  // renders this text verbatim (top of this function).
  if (gateOn && !storedDraft) {
    const id = draftId(instruction);
    const summary = directed?.summary || scene || angle?.label || null;
    const saved = await persistChatDrafts({
      supabase: context.supabase,
      userId: context.userId,
      conversationId: context.conversationId,
      conversation: context.conversation,
      drafts: [{
        id,
        prompt: instruction,
        summary,
        intent: "ad",
        // So the approval turn can pass draft_id ALONE and still get the product photo.
        product_ids: (productIds || []).filter(Boolean),
        // The dropped-in reference, which has no catalog id to be re-resolved from.
        product_image_urls: effectiveProductImageUrls.filter(Boolean),
        // Both decided on THIS turn and needed on the render turn — see normalizeDraft.
        for_another_brand: notOurs,
        textless,
        created_at: new Date().toISOString(),
      }],
    });
    // A draft that did not save cannot be rendered later — the id would resolve to
    // nothing and the owner would be told to approve something that no longer exists.
    // Better to say so now than to hand out a dead id.
    if (!saved.persisted && saved.skipped !== "no_change") {
      return {
        ok: false,
        error: "Couldn't save that image prompt.",
        suggestion: "Tell the user it didn't save and offer to try again.",
      };
    }
    return {
      ok: true,
      awaiting: "user_confirmation",
      draft_id: id,
      prompt: instruction,
      one_line: summary,
      say_to_user:
        "NOTHING has been generated yet and no credits are spent. Describe this picture to the "
        + "user in one or two plain sentences — what is IN the frame and what words are on it — "
        + "with no hex codes and no crop or watermark talk, and never paste the raw prompt. Then "
        + "ask if they want anything changed, and STOP. When they say go, call generate_ad again "
        + `with draft_id "${id}" and nothing else. If they want a change, call generate_ad again `
        + "describing the change, with NO draft_id, and show them the new version.",
    };
  }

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
  const result = await renderCreativeChecked({
    advertiser: business?.name || null,
    headline: overlayText || null,
    // An ad asked for wordless is the one case where text in the frame IS the defect.
    // Nothing checked for it, so "no text images" could be honoured in the brief and
    // then undone by any tail that mentioned text, with no gate downstream to notice.
    textless,
    meter: context?.meter,
    renderArgs: {
    intent: "ad",
    approvedPrompt: instruction,
    // The logo rides LAST so the brief's ordinal ("the LAST image is the logo") holds.
    imageUrls: hasProductPhoto ? [...referenceUrls, logoUrl].filter(Boolean) : [],
    needsText: hasProductPhoto
      ? undefined
      : Boolean(overlayText || cta || (callouts || []).length),
    model: context?.imageModel,
    ctx: context,
    progressLabels: ["Designing your ad image", SAVE_IMAGE_STEP],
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
  // Mark the draft spent, so the turn-memory block stops offering a picture that has
  // already been made. Best-effort: a failed stamp only means the owner might be asked
  // to approve it once more, which is harmless — it must never fail a rendered image.
  if (storedDraft) {
    await persistChatDrafts({
      supabase: context.supabase,
      userId: context.userId,
      conversationId: context.conversationId,
      conversation: context.conversation,
      drafts: [{ ...storedDraft, rendered_at: new Date().toISOString() }],
    });
  }
  return { ok: true, entry: result.entry };
}
