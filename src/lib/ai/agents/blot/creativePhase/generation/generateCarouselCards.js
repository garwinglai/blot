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

export const DEFAULT_CAROUSEL_CARDS = 3;

// Distinct card scenes so a generated carousel tells a small story rather than
// showing the same shot three times. Ordered from most to least essential, so a
// 2-card carousel still gets the two strongest cards.
export const CARD_SCENES = [
  "a clean hero shot of the product, front and center, filling the frame",
  "a close-up on a key feature or detail of the product",
  "the product in real-world use in a natural, relatable setting",
  "a lifestyle scene showing the payoff or result of using the product",
  "the product shown with its packaging or what's included",
];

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
  cardCount = DEFAULT_CAROUSEL_CARDS,
}) {
  const n = Math.min(Math.max(MIN_CAROUSEL_CARDS, cardCount), MAX_CAROUSEL_CARDS, CARD_SCENES.length);
  const cards = [];
  let shared = null;
  let cta = null;

  for (let i = 0; i < n; i++) {
    let gen = null;
    try {
      gen = await generateOneCreative({
        ...baseArgs,
        // Each card gets its own scene; no burned-in overlay text on carousel
        // cards (the headline rides in the card's `name`, not the image).
        directedScene: CARD_SCENES[i],
        directedOverlayText: null,
      });
    } catch (err) {
      console.warn("[generateCarouselCards] card gen threw", {
        plan_id: planId, ad_index: baseArgs?.adIndex, card: i, error: err?.message,
      });
      continue;
    }
    if (gen?.error || !gen?.imageResult?.ok) {
      console.warn("[generateCarouselCards] card gen failed", {
        plan_id: planId, ad_index: baseArgs?.adIndex, card: i,
        error: gen?.error || gen?.imageResult?.error,
      });
      continue;
    }

    const saved = await saveImageToAssets({
      imageUrl: gen.imageResult.url,
      fileName: `carousel-${String(planId).slice(0, 8)}-ad${baseArgs?.adIndex}-card${i}`,
      userId,
      supabase,
      category: "lifestyle",
      sourceUrl: gen.imageResult.url,
    });
    if (!saved?.success || !saved?.data?.id) {
      console.warn("[generateCarouselCards] card save failed", {
        plan_id: planId, ad_index: baseArgs?.adIndex, card: i, error: saved?.error,
      });
      continue;
    }

    const copy = gen.generatedCopy || {};
    cards.push({
      asset_id: saved.data.id,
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
}
