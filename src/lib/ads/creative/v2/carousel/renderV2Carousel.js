/**
 * Draws a written carousel, card by card, on the v2 road: each card is one renderV2Creative ad.
 *
 * ⚠️ PARALLEL WHERE NOTHING DEPENDS, IN ORDER WHERE THE LOOK DOES (owner ask 2026-10-03: save time
 * without losing quality). Every card's photograph starts at once, since none depends on another.
 * Card 1's layout is drawn first, because it sets the look. Then every other card's layout is drawn
 * at once, each given card 1's finished image and HTML to follow. One layout step waits, not a card.
 *
 * ⚠️ EACH CARD IS HANDED BACK AS IT LANDS (onCard), so a build run that ends mid-carousel keeps what
 * it drew and the next run draws only the rest, on card 1's look (`done`).
 */
import { renderV2Creative, photoFor } from "../render/renderV2Creative";
import { onceMoreOnReset } from "../render/onceMoreOnReset";
import { ideaToConcept } from "../ideasToMenu";
import { cardsAsAds } from "./carouselIdea";

export const CARD_ASPECT = "1:1";
// Each card's wall clock, so card 1 and the rest fit one 300s build run between them.
export const CARD_BUDGET_MS = 110000;

/** One card as the ad renderV2Creative draws. Pure. */
export function cardAd(cardIdea) {
  const concept = ideaToConcept(cardIdea);
  return { label: cardIdea.argument, buyer_reason: cardIdea.why, hook: concept.hook, design: concept.design, headline: cardIdea.headline, primary_text: cardIdea.primary_text, description: cardIdea.description, cta: concept.draft.cta };
}

/**
 * @param {object} args.idea the carousel as written (asCarouselAd)
 * @param {{ index: number, url: string, html: string }[]} [args.done] cards already drawn, by index
 * @param {(index: number, out: object) => Promise<void>|void} [args.onCard] called as each card lands
 * @param {boolean} [args.together] draw every card at once, with no card 1 to follow (the timing trial)
 * @param {{ url: string, html: string }} [args.look] the set's look when card 1 itself is redrawn: the
 *   card it replaces, so the new card 1 still matches the cards kept
 * @returns {Promise<{ index: number, imageResult: object, html?: string, overflow?: string[], instruction?: string }[]>}
 */
export async function renderV2Carousel({ idea, brand, logoUrl = null, productUrls = [], facts = [], quotes = null, ctx = null, meter = null, done = [], onCard = null, together = false, look: given = null, cardBudgetMs = CARD_BUDGET_MS }) {
  const ads = cardsAsAds(idea).map(cardAd);
  const count = ads.length;
  const have = new Map(done.map((d) => [d.index, d]));
  const open = ads.map((_, i) => i).filter((i) => !have.has(i));
  // Every photograph at once: none depends on another card.
  const photos = new Map(open.filter((i) => ads[i].design.render === "photo" || ads[i].design.photo).map((i) => [
    i, onceMoreOnReset(() => photoFor({ ad: ads[i], brand, productUrls, ctx, aspectRatio: CARD_ASPECT, meter })),
  ]));
  const draw = async (i, setLook) => {
    const out = await renderV2Creative({
      ad: ads[i], brand, logoUrl, productUrls, facts, quotes, ctx, aspectRatio: CARD_ASPECT, meter, budgetMs: cardBudgetMs,
      photoIn: photos.get(i) || null, card: { index: i, count }, setLook,
    }).catch((err) => ({ imageResult: { ok: false, error: err?.message || "card_failed" } }));
    if (out.imageResult?.ok) await onCard?.(i, out);
    return { index: i, ...out };
  };
  const drawn = [];
  let look = have.get(0) ? { url: have.get(0).url, html: have.get(0).html } : given;
  if (!together && !look && open.includes(0)) {
    const first = await draw(0, null);
    drawn.push(first);
    // Without card 1 there is no look to follow, so the rest wait for the next run.
    if (!first.imageResult?.ok) return drawn;
    look = { url: first.imageResult.url, html: first.html };
  }
  const rest = open.filter((i) => !drawn.some((d) => d.index === i));
  drawn.push(...await Promise.all(rest.map((i) => draw(i, together ? null : look))));
  return drawn.sort((a, b) => a.index - b.index);
}

