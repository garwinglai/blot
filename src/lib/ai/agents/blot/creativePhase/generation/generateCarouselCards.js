/**
 * generateCarouselCards — build a multi-card carousel for ONE cohort box.
 *
 * The single-image generator (generateOneCreative) makes one ad. A carousel
 * needs N distinct cards, so this calls that engine once per card with a
 * different SCENE each time, so the cards read as a set (hero → detail → in use)
 * instead of N near-duplicates. Each card carries its own image + headline +
 * description; the box's shared primary text comes from card 1.
 *
 * The scene list is generation SCAFFOLDING — how to compose the cards — not a
 * format-choice opinion (that's the LLM's, upstream). It just keeps the cards
 * visually distinct. Cards that fail to generate/save are dropped; the caller
 * decides what to do with fewer than 2 (a carousel needs at least 2).
 *
 * Returns { cards, shared, cta } where cards = [{ asset_id, headline,
 * description }], shared = the box-level copy (primary_texts/headlines/
 * descriptions) from the first card, and cta = the first card's CTA — all ready
 * for applyBind.
 */

import { generateOneCreative } from "./generateOneCreative";
import { copyFromGeneratedAd } from "./buildCreativeContext";
import { saveImageToAssets } from "@/services/assets/saveImageToAssets";
import { MIN_CAROUSEL_CARDS, MAX_CAROUSEL_CARDS } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { resolveBeatSequence } from "./carouselBeats";
import { resolveBusinessType } from "./businessTypeRegisters";
import { resolveReviewProof, canQuoteCustomer, reviewsFromAnchors } from "@/lib/ads/creative/resolveReviewProof";

export const DEFAULT_CAROUSEL_CARDS = 3;

/**
 * @param {Object} args
 * @param {Object} args.baseArgs   - the generateOneCreative args for this box
 *                                    (ctx, supabase, userId, plan, product,
 *                                    angle, adIndex, productImageUrls, creativeCtx…).
 * @param {string} args.planId
 * @param {string} args.userId
 * @param {Object} args.supabase
 * @param {number} [args.cardCount]
 * @returns {Promise<{cards: Array, shared: Object|null}>}
 */
export async function generateCarouselCards({
  baseArgs,
  planId,
  userId,
  supabase,
  cardCount = null,
  businessType = null,
}) {
  // ⚠️ THE CARD COUNT FOLLOWS THE ARGUMENT when Blot named one. It picked the
  // beats knowing how many moves this ad needs, and the caller's default is a
  // constant that knows nothing — so a four-beat argument was being cut to three
  // cards by a number nobody chose. An explicit count from the caller still wins.
  const chosenBeats = baseArgs?.angle?.card_beats;
  const wanted = cardCount ?? (Array.isArray(chosenBeats) && chosenBeats.length >= MIN_CAROUSEL_CARDS
    ? chosenBeats.length
    : DEFAULT_CAROUSEL_CARDS);
  const n = Math.min(Math.max(MIN_CAROUSEL_CARDS, wanted), MAX_CAROUSEL_CARDS);

  // WHAT THIS COMPANY SELLS decides how each beat is shot, so it is resolved from
  // the same two facts generateOneCreative uses. Carousels were the one format
  // that never asked (`assignedRegister: cardScene ? null : …`), which is why a
  // service business was handed "hero shot of the product" and a software company
  // was offered its packaging.
  const ctxBusiness = baseArgs?.creativeCtx?.business || null;
  const type = businessType || resolveBusinessType({
    industry: ctxBusiness?.industry || null,
    description: ctxBusiness?.description || null,
    hasProductPhoto: (baseArgs?.productImageUrls || []).length > 0,
  });

  // ⚠️ THE PROOF BEAT IS GATED ON REAL PROOF EXISTING, the same rule the
  // testimonial register runs. A fabricated review misrepresents a CUSTOMER, and
  // no one can consent to a made-up one — so with nothing real to quote the beat
  // leaves the menu rather than being written from nothing.
  const allowProof = canQuoteCustomer(
    resolveReviewProof({ reviews: reviewsFromAnchors(baseArgs?.creativeCtx?.voice_anchors) }),
  );

  // What each card ARGUES, in swipe order. Blot's pick when it made one, checked
  // against the beats this business can reach, topped up when it named too few.
  // Never positional, and never the same beat twice — see carouselBeats.js.
  const beats = resolveBeatSequence({
    chosen: baseArgs?.angle?.card_beats,
    businessType: type,
    cardCount: n,
    allowProof,
  });
  dogfoodLog(`[carousel] ${type} beats: ${beats.map((b) => b.name).join(" → ")}`);

  // Cards are independent generations, so fire them concurrently instead of
  // serially — a 3-card carousel drops from ~3× a single image's time to ~1×.
  // Each slot resolves to { copy } on success or null on any failure; we keep
  // the results index-aligned so the finished cards stay in scene order
  // (hero → detail → in use), and derive the box-level shared copy + CTA from
  // the first successful card by that same order.
  const perfStart = Date.now();
  const results = await Promise.all(
    Array.from({ length: n }, (_, i) => generateOneCarouselCard(i)),
  );
  // Perf timing (dogfood-only, BLOT_DOGFOOD_LOGS=1). Concurrent, so wall time
  // tracks the slowest single card (~1× an image), not n× as the old loop did.
  dogfoodLog(`[perf] carousel ${n} cards ${Date.now() - perfStart}ms (concurrent)`);

  const cards = [];
  let shared = null;
  let cta = null;
  for (const result of results) {
    if (!result) continue;
    const { copy, assetId } = result;
    cards.push({
      asset_id: assetId,
      headline: typeof copy.headline === "string" ? copy.headline : null,
      description: typeof copy.description === "string" ? copy.description : null,
    });
    // The box's shared primary text + CTA = the first successful card's copy.
    if (!shared) {
      shared = copyFromGeneratedAd(copy);
      cta = copy.cta || null;
    }
  }

  return { cards, shared, cta };

  async function generateOneCarouselCard(i) {
    let gen = null;
    try {
      gen = await generateOneCreative({
        ...baseArgs,
        // This card's move in the argument — what the picture shows AND what its
        // line has to do. They travel together deliberately: handing every card
        // the same angle and hook is what produced three paraphrases of one
        // headline burned into three near-identical pictures.
        cardScene: beats[i].scene,
        cardArgument: beats[i].argument,
        // ⚠️ NOT "no text on the card". This only stops a FIXED line being forced
        // onto every card — the art director still sets type in the frame, which
        // is why the same headline appeared on all three before the beats existed.
        // The line now differs because the brief does.
        directedOverlayText: null,
        // Each card argues its own beat, so it must not lead with the angle's
        // hook. Only card 1 does.
        directedHook: beats[i].name === "hook" ? baseArgs?.directedHook || null : null,
        // ⚠️ AN APPROVED SCENE APPROVES THE CARD THE OWNER WAS SHOWN — the first
        // one — not all of them. It short-circuits art direction entirely
        // (generateOneCreative's `approvedText`), so handing it to every card
        // rendered ONE approved picture N times and the beats never reached the
        // image at all: three cards, three byte-identical prompts. Dogfooded
        // 2026-08-17, and it is exactly what Blot describes in chat ("here are the
        // two hook cards... the remaining cards follow the argument from there").
        // Consent is preserved: card 1 is the picture they saw and approved.
        approvedScene: i === 0 ? baseArgs?.approvedScene || null : null,
      });
    } catch {
      return null;
    }
    if (gen?.error || !gen?.imageResult?.ok) {
      return null;
    }

    const saved = await saveImageToAssets({
      imageUrl: gen.imageResult.url,
      fileName: `carousel-${String(planId).slice(0, 8)}-ad${baseArgs?.adIndex}-card${i}`,
      userId,
      supabase,
      category: "lifestyle",
      sourceUrl: gen.imageResult.url,
      generationPrompt: gen.instruction || null,
    });
    if (!saved?.success || !saved?.data?.id) {
      return null;
    }

    return { copy: gen.generatedCopy || {}, assetId: saved.data.id };
  }
}
