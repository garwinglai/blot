/**
 * "Regenerate" on a carousel, on the v2 road (migration item 4): the whole carousel, or one card.
 *
 * ⚠️ THE WHOLE CAROUSEL IS WRITTEN AGAIN BY THE ONE WRITER AND DRAWN CARD 1 FIRST (renderV2Carousel),
 * the same as the build. A carousel the owner made by switching the Format (card 1 is the old single
 * image, nothing written) goes this way too: it is how a switched ad gets its cards.
 * ⚠️ ONE CARD IS REWRITTEN ALONE AND DRAWN ON THE LOOK OF THE CARDS KEPT, so the swipe still reads as
 * one ad. Card 1 redrawn follows the card it replaces.
 * Nothing is written to the ad here: the cards come back for the approval card, like a single image.
 */
import { z } from "zod";
import { writeChatIdeas, chatRenderBudget } from "@/lib/ai/agents/blot/imageTools/makeChatAds";
import { writeAdIdeas } from "@/lib/ads/creative/v2/writeAdIdeas";
import { renderResearchBlock, RESEARCH_SCOPES } from "@/lib/ads/campaignFlow/prompt/renderResearchBlock";
import { cardSchema, CAROUSEL_BRIEF } from "@/lib/ads/creative/v2/carousel/carouselIdea";
import { cardsRepeat, cardsTooLong } from "@/lib/ads/creative/v2/carousel/checkCarousel";
import { checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { menuConcepts } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { ideasToOptions } from "@/lib/ads/creative/v2/ideasToMenu";
import { renderV2Carousel } from "@/lib/ads/creative/v2/carousel/renderV2Carousel";
import { otherAdLines } from "@/lib/ads/creative/v2/reviseAd";
import { isV2 } from "@/lib/ads/creative/v2/flag";
import { fontFamilies } from "@/lib/brand/fontFamilies";
import { brandPrimary } from "@/lib/brand/brandStyle";
import { resolveBrandLogoUrl } from "@/lib/ads/creative/resolveBrandLogo";
import { loadCustomerQuotes } from "@/services/brand/businessFacts";
import { resolveAssetUrls } from "@/services/assets/resolveAssetUrls";
import { isV2Carousel, withCards, boxCarouselIdea } from "./buildV2Carousel";
import { planProduct } from "./writeOpenBoxes";

// The least a card is drawn in: one layout and its review.
export const MIN_CARD_MS = 45000;

/** The 0-based card to redraw alone, or null for the whole carousel. Pure. */
export function cardToRedraw(box, cardNumber) {
  const i = Number(cardNumber) - 1;
  return Number.isInteger(i) && i >= 0 && isV2Carousel(box) && i < box.angle.cards.length && box.cards?.[i]?.asset_id ? i : null;
}

/** What the writer is asked for the whole carousel again. Pure. */
export function wholeCarouselAsk(box, { ownerAsked = null, newAngle = false } = {}) {
  const label = box?.angle?.label;
  const wants = ownerAsked ? ` The owner wants: ${ownerAsked}` : "";
  if (newAngle || !label) return `Make this ad a carousel.${wants}` + (newAngle ? " It argues something new, a different bet from every ad already made." : "");
  return `Make this ad a carousel again, a new take on it. It argues: ${label}.${wants || " New cards and new pictures, the same argument."}`;
}

/** The copy fields asked for, from a written carousel: the ad's lines, and card 1's for the per-card ones. Pure. */
export function carouselCopy(idea, fields = []) {
  const card = idea?.cards?.[0] || {};
  const from = { primary_text: idea?.primary_text, cta: idea?.cta, headline: card.headline, description: card.description };
  return Object.fromEntries(fields.map((f) => [f, from[f]]).filter(([, v]) => v != null));
}

const cardPrompt = ({ research, productTitle, box, index, ownerAsked }) => [
  renderResearchBlock(research, { productTitle, scope: RESEARCH_SCOPES.CREATIVE, creativeV2: true }),
  "You are the creative director at the best performance ad shop in the world.",
  CAROUSEL_BRIEF,
  `THIS CAROUSEL argues: ${box.angle.label}. Its cards, in swipe order:\n${box.angle.cards.map((c, i) => `${i + 1}. ${c.job}: shows ${c.picture} Words: "${c.on_image_words}". Headline: "${c.headline}"`).join("\n")}`,
  `Write card ${index + 1} again and only that card. It keeps its job in the swipe. ${ownerAsked ? `The owner wants: ${ownerAsked}` : "Give it a new picture, stronger than the one it has."}`
  + " Its words change only when the owner asked for that or the new picture needs it. Every other card stays as it is, so it must not repeat what they say or show.",
].join("\n\n");

/** One card rewritten, with the swipe held together. */
async function rewriteCard({ research, productTitle, box, index, ownerAsked, meter }) {
  const others = box.angle.cards.filter((_, i) => i !== index);
  // Only a repeat the new card makes: the others are kept as they are.
  const mine = new RegExp(`and ${others.length + 1} (say|show)`);
  // ⚠️ THE CHECKS ONE AD GETS, ON THE CARD (live test 2026-10-05): checked only for length and repeats,
  // a redrawn card 1 spoke a customer's words as its own, which every other ad is sent back for.
  const asAd = (c) => ({ ...boxCarouselIdea(box), ...c, argument: box.angle.label, cards: undefined });
  const check = (o) => [
    ...checkV2Concepts(menuConcepts(ideasToOptions(o.ads.map(asAd))), research),
    ...cardsTooLong(o.ads), ...cardsRepeat([...others, ...o.ads]).filter((f) => mine.test(f)),
  ];
  const { object } = await writeAdIdeas({
    prompt: cardPrompt({ research, productTitle, box, index, ownerAsked }),
    schema: z.object({ ads: z.array(cardSchema).length(1).describe("The one card, rewritten.") }), check, meter, repairs: 1,
  });
  return object.ads[0];
}

/**
 * @returns {Promise<{ copyValues: object, mediaResult: object }>} mediaResult carries `cards` for the approval card
 */
export async function regenerateV2Carousel({ supabase, userId, plan, box, creatives = [], ctx = null, research, brandKit, fields = [], ownerAsked = null, newAngle = false, cardNumber = null, meter, save }) {
  const index = newAngle ? null : cardToRedraw(box, cardNumber);
  const product = planProduct(plan);
  const productTitle = research?.sections?.product?.title || product.title;
  const context = { ...(ctx || {}), supabase, userId };

  let idea;
  if (index == null) {
    const sameAngle = !newAngle && isV2(box?.angle);
    const written = await writeChatIdeas(context, {
      product, kind: "chat", count: 1, carousel: true, ownerSaid: wholeCarouselAsk(box, { ownerAsked, newAngle }),
      alreadyMade: [...otherAdLines(creatives, box?.ad_index), ...(newAngle && box?.angle?.label ? [`- ${box.angle.label}`] : [])],
      ...(sameAngle && { newTakeOf: [{ words: box.angle.hook || "", picture: box.angle.design?.picture || "" }] }),
    });
    idea = written.ideas?.[0];
    if (!idea?.cards?.length) return { copyValues: {}, mediaResult: { error: "carousel_not_written", message: "The carousel couldn't be written this time, so nothing changed. Try again." } };
  } else {
    const card = await rewriteCard({ research, productTitle, box, index, ownerAsked, meter: meter("creative") });
    const cards = box.angle.cards.map((c, i) => (i === index ? card : c));
    idea = { ...boxCarouselIdea({ ...box, angle: { ...box.angle, cards } }) };
  }

  const urls = await resolveAssetUrls(supabase, userId, (box.cards || []).map((c) => c?.asset_id).filter(Boolean));
  const looks = { 0: box.carousel_look?.html || "" };
  const kept = index == null ? [] : box.cards.flatMap((c, i) => (i !== index && urls[c.asset_id] ? [{ index: i, url: urls[c.asset_id], html: looks[i] || "" }] : []));
  const oldFirst = box.cards?.[0]?.asset_id ? urls[box.cards[0].asset_id] : null;
  const [logoUrl, quotes] = await Promise.all([resolveBrandLogoUrl(supabase, userId).catch(() => null), loadCustomerQuotes(supabase, { userId }).catch(() => [])]);
  // What is left of the turn, split between card 1 and the rest, which are drawn at once.
  const budget = chatRenderBudget(ctx);
  // ⚠️ TOO LITTLE TURN LEFT TO DRAW, NOTHING IS DRAWN: a draw past the turn's end is paid for and lost.
  if (budget < (index == null ? 2 : 1) * MIN_CARD_MS) {
    return { copyValues: {}, mediaResult: { error: "carousel_out_of_time", message: "Writing the cards took most of the time this turn, so nothing was drawn and nothing changed. Try again." } };
  }
  const cardBudgetMs = index == null ? Math.floor((budget - 5000) / 2) : budget - 5000;
  const landed = new Map();
  const out = await renderV2Carousel({
    idea, brand: { name: brandKit?.business_name || null, color: brandPrimary(brandKit?.colors), fonts: fontFamilies(brandKit?.typography) },
    logoUrl, productUrls: product.productUrls || [], facts: [research?.sections?.product?.price_display].filter(Boolean), quotes,
    ctx: context, meter: meter("image"), done: kept, look: index === 0 && oldFirst ? { url: oldFirst, html: looks[0] } : null, cardBudgetMs,
    onCard: async (i, drawn) => {
      const saved = await save({
        imageUrl: drawn.imageResult.url, fileName: `regen-${String(plan?.id || "").slice(0, 8)}-ad${box?.ad_index}-card${i + 1}`,
        userId, supabase, category: "general", sourceUrl: drawn.imageResult.url, generationPrompt: drawn.instruction || null,
      });
      if (saved?.success && saved?.data?.id) landed.set(i, saved.data.id);
    },
  });
  const want = index == null ? idea.cards.map((_, i) => i) : [index];
  if (want.some((i) => !landed.has(i))) {
    console.warn("[regenerateV2Carousel] cards missing", { ad_index: box?.ad_index, want: want.length, landed: [...landed.keys()], failed: out.filter((c) => !c.imageResult?.ok).map((c) => ({ index: c.index, error: c.imageResult?.error })) });
    return { copyValues: {}, mediaResult: { error: `carousel_partial:${landed.size}/${want.length}`, message: "Not every card came back in time, so nothing changed. Try again." } };
  }
  const cards = index == null
    ? idea.cards.map((c, i) => ({ asset_id: landed.get(i), headline: c.headline || null, description: c.description || null }))
    : box.cards.map((c, i) => (i === index ? { ...c, asset_id: landed.get(i), headline: idea.cards[i].headline || null, description: idea.cards[i].description || null } : c));
  const next = index == null ? withCards(box, idea) : { angle: { ...box.angle, cards: idea.cards } };
  const angle = { ...next.angle, ...(newAngle && { label: idea.argument, buyer_reason: idea.why || null }) };
  return {
    copyValues: index == null ? carouselCopy(idea, fields) : {},
    mediaResult: {
      mediaType: "carousel", cards, angle, card_redrawn: index == null ? null : index + 1,
      still_off: out.flatMap((c) => c.overflow || []), direction_used: ownerAsked || null, reference_used: false,
    },
  };
}
