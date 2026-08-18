/**
 * generateCarouselCards — build a multi-card carousel for ONE cohort box.
 *
 * The single-image generator (generateOneCreative) makes one ad. A carousel is
 * not N ads: it is ONE object read in one swipe, so every card has to add
 * something the last one did not — in the PICTURE and in the WORDS, which fail
 * independently and are fixed separately.
 *
 * The picture comes from this card's BEAT (carouselBeats.js), chosen per card and
 * briefed per card, because a scene written for a whole set anchors and flattens
 * (see angleDirection.js).
 *
 * The words come from ONE call for the whole carousel (planCardLines.js), because
 * "no two cards say the same thing" is a constraint BETWEEN cards and N
 * independent calls cannot enforce one. Giving each card its own beat was not
 * enough on its own: two cards can each argue their own beat and still open with
 * the same sentence, which is exactly what shipped.
 *
 * Each card carries its own image + headline + description; the box's shared
 * primary text comes from card 1. Cards that fail to generate/save are dropped;
 * the caller decides what to do with fewer than 2 (a carousel needs at least 2).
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
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { logEvent } from "@/lib/utils/eventLog";
import { resolveBeatSequence } from "./carouselBeats";
import { planCardLines, repeatedLines, lastCardLinesFailure } from "./planCardLines";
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

  // Each slot resolves to { copy } on success or null on any failure; the results
  // stay index-aligned so the finished cards keep their beat order, and the
  // box-level shared copy + CTA come from the first successful card.
  // ⚠️ THE LINES ARE WRITTEN TOGETHER, BEFORE ANY CARD RUNS. The cards generate
  // concurrently, so no card can see what its siblings wrote, and all of them get
  // the same angle, product and brand — so they converge. Dogfooded 2026-08-18:
  // four distinct pictures under "Still building Meta ads by hand?" three times.
  // Giving each card its own beat was necessary and not sufficient; two cards can
  // each argue their own beat and still open with the same sentence. Distinctness
  // is a constraint BETWEEN cards, and N independent calls cannot enforce one.
  // Same argument planCohortBriefs already makes for ads in a set.
  //
  // ⚠️ METERED HERE, not declared covered upstream. The cohort build wraps itself
  // in a meter but the REGEN path does not, and this pass runs on both — so
  // naming buildCohortCreatives as its covering scope would be true of one caller
  // and false of the other, which is the shape of an unbilled call site. Same
  // action as the rest of the creative work it belongs to.
  const plannedLines = await runWithUsageMeter(
    userId && supabase ? { userId, supabase, action: "creative" } : null,
    () => planCardLines({
      angle: baseArgs?.angle,
      beats,
      creativeCtx: baseArgs?.creativeCtx,
      product: baseArgs?.product,
    }),
  );
  // ⚠️ OBSERVABLE, NOT JUST LOGGED TO A CONSOLE NOBODY READS. Both ways this can
  // fail are silent by construction: a failed pass returns null and every card
  // quietly writes its own line, and a pass that returns repeats produces an ad
  // that looks finished. That is exactly how the art director's template fallback
  // hid for months — the only visible symptom was an ad someone had to notice.
  // Same event log, same reason.
  // ⚠️ AN ARRAY OF NULLS IS A FAILURE TOO, and it was slipping past this check.
  // mapCardLines always returns an array of the right length, so a pass that
  // produced nothing usable comes back as [null, null, null, null] — truthy, and
  // silently indistinguishable from success. Probed 2026-08-18: two of three
  // calls landed here and nothing was logged either time.
  // ⚠️ PARTIAL COUNTS AS FAILED. `some(Boolean)` was not enough either: one filled
  // slot out of four is truthy, and the three empty cards fall back to writing
  // their own lines — which is the converged set, on most of the carousel, with
  // nothing logged. Every card either got a planned line or this did not work.
  const filled = (plannedLines || []).filter(Boolean).length;
  const complete = filled === n;
  const dupes = repeatedLines(plannedLines);
  if (!complete || dupes.length) {
    logEvent({
      level: "warn",
      source: "creative-generation",
      eventType: complete ? "carousel.lines_repeat" : "carousel.lines_pass_failed",
      message: complete
        ? "The carousel's lines came back with two cards saying the same thing"
        : "The carousel line pass returned nothing, so each card wrote its own",
      context: {
        plan_id: planId, ad_index: baseArgs?.adIndex ?? null, cards: n, dupes,
        filled, reason: complete ? null : lastCardLinesFailure(),
      },
      userId,
    }).catch(() => {});
  }

  const perfStart = Date.now();
  const results = await Promise.all(
    Array.from({ length: n }, (_, i) => generateOneCarouselCard(i, plannedLines?.[i] || null)),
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

  // ⚠️ CHECK THE LINES THAT ACTUALLY SHIPPED, not the ones that were planned.
  // The check above only ever saw plannedLines, so the case it most needed to
  // catch was the one case it could not see: when the pass FAILS, plannedLines is
  // empty, there is nothing to compare, and every card falls back to writing its
  // own — which is precisely when they converge. Dogfooded 2026-08-18, a Lolliday
  // carousel shipped "Florals handled. You just show up." beside "Florals done.
  // You just show up." and the only thing logged was the pass failure.
  //
  // These are the headlines a person will read, whatever produced them.
  const shippedDupes = repeatedLines(cards);
  if (shippedDupes.length) {
    logEvent({
      level: "warn",
      source: "creative-generation",
      eventType: "carousel.shipped_lines_repeat",
      message: "Two cards in this carousel say the same thing",
      context: {
        plan_id: planId,
        ad_index: baseArgs?.adIndex ?? null,
        dupes: shippedDupes,
        planned: filled === n,
        lines: cards.map((c) => c.headline),
      },
      userId,
    }).catch(() => {});
  }

  return { cards, shared, cta };

  async function generateOneCarouselCard(i, planned) {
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
        // The line this card was given by the set-aware pass. It rides as the
        // on-image words too, so the picture and the card say the same thing —
        // before this, the art director wrote its own type from the angle and
        // every card's picture carried the same sentence.
        directedOverlayText: planned?.on_image || null,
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

    // ⚠️ THE PLANNED LINE WINS. The per-card copy pass still runs (the card needs
    // a description, and the box needs shared primary text from card 1), but its
    // headline is the one that converged. The set-aware line is the whole point.
    const copy = gen.generatedCopy || {};
    return {
      copy: planned?.headline ? { ...copy, headline: planned.headline } : copy,
      assetId: saved.data.id,
    };
  }
}
