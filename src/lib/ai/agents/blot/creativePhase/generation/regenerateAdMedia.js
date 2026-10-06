/**
 * regenerateAdMedia — redraw ONE ad's picture in its EXISTING format.
 *
 * The media half of the "Regenerate ad" flow. It produces new pixels and saves
 * them to the asset library, and that is ALL it does: the ad itself is never
 * touched here. Binding is the caller's job, and in the live flow the caller is
 * an approval card the user has to click. Generating and committing are separate
 * steps on purpose (CLAUDE.md human-in-the-loop).
 *
 * Format is preserved, not re-decided — a carousel comes back a carousel with
 * the same number of cards, a video comes back a video, a single image comes
 * back a single image. The user asked for a redraw, not a different kind of ad.
 *
 * Returns { assetId } | { cards } on success, { error, message } on failure,
 * where `message` is the plain-English line to show the user.
 */

import { MIN_CAROUSEL_CARDS } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { resolveAssetUrls } from "@/services/assets/resolveAssetUrls";
import { readAdImageText } from "./readAdImageText";
import { saveImageToAssets } from "@/services/assets/saveImageToAssets";
import { getPlanProductForCreative } from "@/lib/ads/plan/planAccessors";
import { meterFor } from "@/lib/billing/credits";
import { generateOneCreative } from "./generateOneCreative";
import { generateCarouselCards } from "./generateCarouselCards";
import { generateProductMotionVideo } from "./generateProductMotionVideo";
import { resolveBoxMode } from "./buildCohortCreatives";
import { resolveBusinessType } from "./businessTypeRegisters";
import { stripIdentityLock } from "./artDirectAd";

/**
 * Which format this ad actually is today. Carousel is a real column; VIDEO is
 * not — a creative is a video when its bound asset is a video file (the same
 * rule MediaTypeField and the push bridge use, since a drop-in clip leaves
 * media_type at "image"). So the asset's mime, not the column, decides.
 */
export async function resolveAdMediaType(supabase, userId, box) {
  // A carousel with no cards yet is still a carousel: the owner set the Format, and the v2 redo
  // (regenerateV2Carousel) writes its cards. It used to read as a single image and redraw one.
  if (box?.media_type === "carousel") return "carousel";
  if (!box?.asset_id) return "image";
  const { data: asset } = await supabase
    .from("assets")
    .select("mime_type")
    .eq("id", box.asset_id)
    .eq("user_id", userId)
    .maybeSingle();
  return (asset?.mime_type || "").startsWith("video/") ? "video" : "image";
}

/**
 * The words on this ad's CURRENT picture, when we're keeping them and the ad has
 * no record of what they are.
 *
 * Only runs on the one case that needs it: mode `keep`, nothing stored, no
 * explicit replacement, and an image to look at. Every ad made before the box
 * started storing its overlay is that case exactly once — the recovered words are
 * persisted on approval, so the second redraw of the same ad reads nothing.
 *
 * Null means no words to keep, which is a real answer for a picture that never
 * had any.
 */
export async function recoverWords({ supabase, userId, box, overlayMode, overlayText }) {
  if (overlayMode !== "keep") return null;
  if (box?.overlay?.text) return null;
  if (typeof overlayText === "string" && overlayText.trim()) return null;
  if (!box?.asset_id) return null;
  const urls = await resolveAssetUrls(supabase, userId, [box.asset_id]);
  return (await readAdImageText(urls?.[box.asset_id])) || null;
}

/**
 * Turn "what should happen to the words on this ad" into generator args.
 *
 * `keep` is the default because a redraw is a request for a new PICTURE, not a
 * new ad. Silently dropping the headline was the old behavior and it made a
 * regenerate feel like a downgrade — the ad came back on-brand, well-composed,
 * and saying nothing.
 */
export function resolveOverlay({ box, overlayMode = "keep", overlayText = null }) {
  const explicit = typeof overlayText === "string" && overlayText.trim() ? overlayText.trim() : null;
  if (overlayMode === "none") {
    return { suppressOverlayText: true };
  }
  if (overlayMode === "new") {
    // Explicit replacement words win. Otherwise hand the art director nothing
    // and let it write to the shot it designs.
    return explicit ? { directedOverlayText: explicit } : {};
  }
  // keep — replay exactly what this ad already says, including its callouts and the
  // small line low in the frame, so only the picture moves.
  //
  // ⚠️ `prior.cta` IS READ FOR ADS STORED BEFORE THE 2026-09-09 RENAME. Those rows carry
  // the old key and dropping it would silently strip a line the owner approved. Replaying
  // it under the new name is also the migration: the words come back as fine print rather
  // than as a drawn button, which is the point of the rename.
  const prior = box?.overlay || null;
  return {
    directedOverlayText: explicit || prior?.text || null,
    directedCallouts: prior?.callouts || [],
    directedReassurance: prior?.reassurance ?? prior?.cta ?? null,
  };
}

/**
 * The prompt that produced the ad's CURRENT picture, trimmed to the part that
 * describes the shot.
 *
 * A redraw runs the same angle, the same product and the same menus as the run
 * before it, so with nothing else to go on the model lands on whichever register
 * reads most obvious and lands there every time. Feeding back what it already
 * did is the cheapest possible fix: the text is already on the asset.
 *
 * Returns null when there's nothing saved, which just means no anti-repetition
 * signal rather than a failed redraw.
 */
const PRIOR_SHOT_CHARS = 600;

export async function describePriorShot(supabase, userId, box) {
  if (!box?.asset_id) return null;
  try {
    const { data } = await supabase
      .from("assets")
      .select("generation_prompt")
      .eq("id", box.asset_id)
      .eq("user_id", userId)
      .maybeSingle();
    const prompt = typeof data?.generation_prompt === "string" ? data.generation_prompt.trim() : "";
    if (!prompt) return null;
    // Drop the identity lock. It's the same sentence on every ad, so it carries
    // no information about THIS shot and would eat the budget. Stripped by the
    // module that writes it, so the two can't drift apart.
    return stripIdentityLock(prompt).slice(0, PRIOR_SHOT_CHARS);
  } catch {
    return null;
  }
}

/**
 * @param {Object} args
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.planId
 * @param {Object} args.plan  - campaign_plans row
 * @param {Object} args.box   - the creative box being redrawn
 * @param {Object} [args.ctx] - runtime ctx (imageModel), when one exists
 * @param {"keep"|"new"|"none"} [args.overlayMode] - what happens to the words ON
 *        the picture. "keep" (the default) re-renders the ad's existing words on
 *        the new shot; "new" lets the art director write fresh ones; "none" asks
 *        for a clean image. Before this existed every redraw was silently "none",
 *        so regenerating a working ad stripped its text.
 * @param {string|null} [args.overlayText] - explicit replacement words.
 * @param {string|null} [args.imageDirection] - what the user wants DIFFERENT
 *        about the shot ("outdoors", "show it in use"). Rides as a scene ask.
 * @param {string|null} [args.referenceUrl] - an ad the user dragged in THIS
 *        conversation to build from. Overrides whatever reference the box was
 *        originally built with, because the one they just shared is the one they
 *        mean. Null leaves the box's own mode alone.
 * @param {boolean} [args.replicateExactly] - copy the reference's layout, versus
 *        taking only its style. Same two-way split as the cohort build's
 *        `replicate` / `like_this`.
 */
export async function regenerateAdMedia({
  supabase, userId, planId, plan, box, ctx = null,
  overlayMode = "keep",
  overlayText = null,
  imageDirection = null,
  referenceUrl = null,
  replicateExactly = false,
}) {
  const adIndex = box?.ad_index;

  // The angle is the brief. Without one there's nothing to draw toward, and a
  // generic product-on-a-background render spends real money — the same honest
  // failure the cohort build takes (see generateOneCreative's no_direction).
  if (!box?.angle) {
    return {
      error: "no_angle",
      message: "This ad has no angle yet, so there's nothing to redraw it from. Agree the direction first.",
    };
  }

  const mediaType = await resolveAdMediaType(supabase, userId, box);

  // Same mode resolution the cohort build uses, with ONE deliberate change: an
  // `as_is` box (the user's own finished creative, dropped in) would come back
  // byte-identical, since as-is skips generation entirely. Regenerating it means
  // generating FROM their image instead — treat it as a seed.
  const providedAssetId = box?.provided_image?.asset_id || null;
  const urlByAssetId = providedAssetId
    ? await resolveAssetUrls(supabase, userId, [providedAssetId])
    : {};
  const boxResolved = resolveBoxMode(box, urlByAssetId);
  // An ad dragged into the composer for THIS redraw outranks whatever the box was
  // originally built from. Before this, the box was the only source of a
  // reference, so an ad shared at the moment of asking was dropped on the floor —
  // and the model, having no way to know, reported that it had matched it.
  const resolved = referenceUrl
    ? { mode: "reference", seedUrls: null, referenceUrl, replicateExactly: !!replicateExactly }
    : boxResolved;
  const mode = resolved.mode === "as_is" ? "seed" : resolved.mode;

  const product = getPlanProductForCreative(plan?.plan_data);
  // RECOVER THE WORDS HERE, not further up the call chain. The read used to live
  // only in ask_redraw_options, so "keep the words" worked when Blot had just
  // asked and silently produced a clean image on every other route: the refresh
  // icon on the approval card, and any turn where the user was SPECIFIC enough
  // ("keep the same text") that Blot skipped the ask. The more precise the user
  // was, the less it worked.
  //
  // Worse, it failed even when the words were known: Blot quoted "1,000s of pet
  // parents switched" back to the user, they said keep it, and `keep` then looked
  // the words up on the ad, where nothing was stored. Reading them at the point of
  // generation means every route gets the same answer and nothing has to be
  // carried through the conversation.
  const recovered = await recoverWords({ supabase, userId, box, overlayMode, overlayText });
  const overlayArgs = resolveOverlay({
    box: recovered ? { ...box, overlay: recovered } : box,
    overlayMode,
    overlayText,
  });
  // What the shot being replaced actually was. The prompt that made it is saved
  // on its asset, so this costs one read and is the only thing that differs
  // between two runs of an otherwise identical brief.
  const replacingDirection = await describePriorShot(supabase, userId, box);
  const baseArgs = {
    ctx: { imageModel: ctx?.imageModel || null, userId, supabase },
    supabase,
    userId,
    plan,
    product,
    angle: box.angle,
    adIndex,
    // Reference mode passes no product seed: the shared image is the STYLE, and
    // the real product is resolved downstream from the catalog.
    productImageUrls: mode === "reference" ? [] : (resolved.seedUrls || []),
    referenceAdUrls: mode === "reference" && resolved.referenceUrl ? [resolved.referenceUrl] : [],
    replicateExactly: mode === "reference" && resolved.replicateExactly,
    // The picture changes; the Meta COPY is decided separately (and only if the
    // user asked for it), so don't pay for copy nobody will read.
    skipCopy: true,
    // The words ON the picture are a different thing from Meta copy, and they
    // are the ad's hook. "keep" replays what this ad already says; "new" hands
    // the art director a blank and lets it write to the shot it designs.
    ...overlayArgs,
    replacingDirection,
    // A redraw with no direction is a re-roll of the same brief. With one, it's
    // the user's ask and it outranks the rotation, exactly like the chat path's
    // scene prompt.
    scenePrompt: typeof imageDirection === "string" && imageDirection.trim()
      ? imageDirection.trim()
      : undefined,
  };

  console.log("[regenerate-media] start", { planId, adIndex, mode, mediaType });

  // ⚠️ WHAT ACTUALLY REACHED THE MODEL, built ONCE for every format. These started
  // life on the single-image return only, which quietly made them wrong in the
  // other direction for the other two: a carousel redrawn against a reference
  // came back with reference_used undefined, and the tool then told Blot it had
  // used no reference at all. The claim and its evidence have to travel together
  // or one of them is fiction, so nothing returns success without this.
  const usedReference = mode === "reference" && !!resolved.referenceUrl;
  const report = {
    mediaType,
    reference_used: usedReference,
    reference_fidelity: usedReference ? (resolved.replicateExactly ? "exact" : "inspired") : null,
    direction_used: baseArgs.scenePrompt || null,
  };

  if (mediaType === "carousel") {
    const existing = Array.isArray(box.cards) ? box.cards : [];
    // The generator floors at MIN_CAROUSEL_CARDS, so asking for one card back
    // would return two and break the positional swap below. A one-card carousel
    // can't be pushed to Meta anyway — say so instead of silently reshaping it.
    if (existing.length < MIN_CAROUSEL_CARDS) {
      return {
        error: "carousel_missing_cards",
        message: `This carousel needs at least ${MIN_CAROUSEL_CARDS} cards before Blot can redraw it.`,
      };
    }
    const { cards } = await generateCarouselCards({
      baseArgs, planId, userId, supabase, cardCount: existing.length,
      // A redraw has no creativeCtx to read the business off, so it comes from
      // the turn's own brand context — the same two facts, the same resolver.
      // Without it every redrawn carousel would silently fall back to the
      // ecommerce staging, which is the bug the beats exist to end.
      businessType: resolveBusinessType({
        industry: ctx?.brandKit?.industry || ctx?.businessProfile?.industry || null,
        description: ctx?.brandKit?.business_description
          || ctx?.businessProfile?.business_description || null,
        hasProductPhoto: (resolved.seedUrls || []).length > 0,
      }),
    });
    // generateCarouselCards drops failed cards, which shifts every later card's
    // position. A partial set can't be mapped back onto the existing cards
    // safely, so keep the carousel exactly as it was and say so, rather than
    // silently rebuilding it with the wrong images in the wrong slots.
    if (cards.length !== existing.length) {
      return {
        error: `carousel_partial:${cards.length}/${existing.length}`,
        message: "Only some carousel images came back, so nothing changed. Try again.",
      };
    }
    // Positional swap: each card keeps its own headline and description, and
    // only the picture changes.
    return { ...report, cards: existing.map((c, i) => ({ ...c, asset_id: cards[i].asset_id })) };
  }

  if (mediaType === "video") {
    const res = await generateProductMotionVideo({
      baseArgs, planId, userId, supabase,
      // The words this ad already has, so the clip's text plates say what the ad says.
      // Without this the regenerated clip comes back wordless (skipCopy is true here).
      existingCopy: box || null,
      // Required, not optional: runFalOp only reserves credits when given a
      // meter, and a reel is the most expensive thing Blot generates.
      meter: meterFor({ userId, supabase }, "video"),
    });
    if (res.videoAssetId) return { ...report, assetId: res.videoAssetId };
    // The clip failed but the seed frame may have landed. Don't silently
    // downgrade the ad's format to an image — the user asked for a video back.
    return {
      error: res.error || "video_generation_failed",
      message: "The video didn't come back this time, so nothing changed. Try again.",
      instruction: res.instruction || null,
    };
  }

  const gen = await generateOneCreative(baseArgs);
  if (gen?.error === "no_product_image") {
    return {
      error: "no_product_image",
      message: "There's no product photo to build from. Add one to the product, then try again.",
    };
  }
  if (gen?.error || !gen?.imageResult?.ok) {
    return {
      error: gen?.error || gen?.imageResult?.error || "image_generation_failed",
      message: gen?.imageResult?.outOfCredits
        ? "You're out of image credits."
        : "The image didn't come back this time, so nothing changed. Try again.",
      instruction: gen?.instruction || null,
    };
  }

  const saved = await saveImageToAssets({
    imageUrl: gen.imageResult.url,
    fileName: `regen-${String(planId).slice(0, 8)}-ad${adIndex}`,
    userId,
    supabase,
    category: "lifestyle",
    sourceUrl: gen.imageResult.url,
    // The exact text the image model got, so the owner can always read back why
    // this version looks the way it does.
    generationPrompt: gen.instruction || null,
  });
  if (!saved?.success || !saved?.data?.id) {
    return {
      error: `asset_save_failed: ${saved?.error || "unknown"}`,
      message: "The new image couldn't be saved. Try again.",
    };
  }
  return {
    ...report,
    assetId: saved.data.id,
    previewUrl: saved.data.url || null,
    overlay: nextOverlay({ box, overlayMode, overlayText, recovered }),
    // What actually happened to the words, so the caller can't narrate a
    // carry-over that didn't happen. Asking for "keep" on an ad with no record
    // of its own words is silently a "none" — the picture comes back clean and
    // the only person who knows is the one looking at it.
    overlay_mode: overlayMode,
    words_carried: overlayArgs.directedOverlayText || null,
    words_recovered: !!recovered,
  };
}

/**
 * What the NEW picture says, for the box's record — or `undefined` to leave the
 * existing record alone.
 *
 * The honest case is "new" with no explicit words: the art director wrote them
 * into the shot and we never see them, so the old record is now a lie. Clearing
 * it is right. Replaying stale words onto an image that says something else is
 * the failure mode this whole field exists to prevent.
 */
export function nextOverlay({ box, overlayMode, overlayText, recovered = null }) {
  const explicit = typeof overlayText === "string" && overlayText.trim() ? overlayText.trim() : null;
  if (overlayMode === "none") return null;
  if (overlayMode === "new") return explicit ? { text: explicit, callouts: [], reassurance: null } : null;
  if (explicit) {
    // `cta` read for drafts stored before the 2026-09-09 rename — see normalizeOverlay.
    return {
      text: explicit,
      callouts: box?.overlay?.callouts || [],
      reassurance: box?.overlay?.reassurance ?? box?.overlay?.cta ?? null,
    };
  }
  // Words read back off the picture rather than remembered. Writing them down is
  // what stops this ad ever needing the vision call again, and the user has just
  // approved an image built from them.
  if (recovered) return recovered;
  // keep — same words, same record. Nothing to write.
  return undefined;
}
