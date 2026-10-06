/**
 * A draft's carousel box built on the v2 road (migration item 4, behind CAROUSEL_ADS_ENABLED).
 *
 * The cards the one writer wrote ride on the box's angle (withIdea). Each is drawn by
 * renderV2Carousel, and saved as it lands to `carousel_drawn` (with card 1's look), not to the
 * box's cards: a run that ends mid-carousel keeps what it drew, the box stays open (no media yet),
 * and the next run draws only the missing cards on card 1's look. The finished set is bound once.
 *
 * ⚠️ HEARTBEAT PER CARD. A carousel takes two to four minutes; the build heartbeats between ads,
 * so without one per card a live run looks dead to the lease and is taken over mid-carousel.
 */
import { renderV2Carousel } from "@/lib/ads/creative/v2/carousel/renderV2Carousel";
import { saveImageToAssets } from "@/services/assets/saveImageToAssets";
import { resolveAssetUrls } from "@/services/assets/resolveAssetUrls";
import { MIN_CAROUSEL_CARDS } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { updateDraft } from "../tools/sharedHelpers";
import { resolveBrandLogoUrl } from "@/lib/ads/creative/resolveBrandLogo";
import { loadCustomerQuotes } from "@/services/brand/businessFacts";
import { fetchProductGrounding } from "@/lib/ai/shared/productImages";
import { fontFamilies } from "@/lib/brand/fontFamilies";
import { hexes } from "@/lib/ads/creative/brandColors";
import { isV2 } from "@/lib/ads/creative/v2/flag";
import { ideaToBoxAngle } from "@/lib/ads/creative/v2/ideaToBox";
import { otherAdLines } from "@/lib/ads/creative/v2/reviseAd";
import { writeChatIdeas } from "@/lib/ai/agents/blot/imageTools/makeChatAds";

/** Whether the box is a written v2 carousel. Pure. */
export const isV2Carousel = (box) => Array.isArray(box?.angle?.cards) && box.angle.cards.length >= MIN_CAROUSEL_CARDS && Boolean(box?.angle?.design?.picture);

/**
 * A campaign ad the writer marked as a carousel (ideaSchema menuAdSchema), its cards not written yet.
 * They are written here, in the build every path runs, from the ad the owner picked. Pure.
 */
export const needsCards = (box) => isV2(box?.angle) && box.angle.design?.carousel === true && !(box.angle.cards?.length >= MIN_CAROUSEL_CARDS);

/** What the writer is asked when it turns a picked ad into a carousel. Pure. */
export function carouselAsk(box) {
  const a = box.angle;
  return `Make this ad a carousel, keeping its argument and its words. It argues: ${a.label}.`
    + `${a.hook ? ` Its words on the image: "${a.hook}".` : ""} Its picture: ${a.design?.picture || ""}`
    + `${box.agreed_copy?.primary_text ? ` Its primary text: "${box.agreed_copy.primary_text}".` : ""}`;
}

/** The box with its carousel's cards written in; the argument and agreed copy stay as picked. Pure. */
export function withCards(box, idea) {
  const angle = ideaToBoxAngle(idea);
  // An ad the owner built by hand has no angle: the written carousel's argument is its label (live test 2026-10-05).
  return { ...box, angle: { ...(box.angle || {}), ...angle, label: box.angle?.label || angle.label, design: { ...angle.design, carousel: true } } };
}

/** Writes a marked box's cards and saves them, so a run that ends after this resumes at the drawing. */
export async function writeBoxCards(ctx, { supabase, userId, planId, box, creatives, product }) {
  const { ideas } = await writeChatIdeas(ctx, { product, kind: "chat", count: 1, carousel: true, ownerSaid: carouselAsk(box), alreadyMade: otherAdLines(creatives, box.ad_index) });
  if (!ideas?.[0]?.cards?.length) return null;
  const next = withCards(box, ideas[0]);
  await updateDraft(supabase, userId, planId, (cur) => ({ creatives: (cur || []).map((c) => (c?.ad_index === box.ad_index ? { ...c, angle: next.angle } : c)) }));
  return next;
}

/** The written carousel as renderV2Carousel reads it, from the box. Pure. */
export function boxCarouselIdea(box) {
  const a = box.angle;
  return { argument: a.label, why: a.buyer_reason, awareness: a.awareness, format: a.design?.format, primary_text: box.agreed_copy?.primary_text || "", cta: box.agreed_copy?.cta || null, kind: a.tags?.format, hook_type: a.tags?.hook_type, offer: a.tags?.offer, cards: a.cards };
}

/** The bound cards, in swipe order, from what was drawn. Pure. */
export function boundCards(written, drawn) {
  const byIndex = new Map((drawn || []).map((d) => [d.index, d]));
  return written.flatMap((c, i) => (byIndex.get(i)?.asset_id ? [{ asset_id: byIndex.get(i).asset_id, headline: c.headline || null, description: c.description || null }] : []));
}

/**
 * @returns {Promise<{ cards: object[], drawn: number, failed: number }>} the cards ready to bind
 */
export async function drawV2CarouselBox({ supabase, userId, planId, box, brand, logoUrl, productUrls, facts, quotes, ctx, meter, gate }) {
  const written = box.angle.cards;
  const before = Array.isArray(box.carousel_drawn) ? box.carousel_drawn : [];
  const urls = before.length ? await resolveAssetUrls(supabase, userId, before.map((d) => d.asset_id)) : {};
  const done = before.filter((d) => urls[d.asset_id]).map((d) => ({ index: d.index, url: urls[d.asset_id], html: d.index === 0 ? box.carousel_look?.html || "" : "" }));
  const drawn = [...before];
  const onCard = async (index, out) => {
    const saved = await saveImageToAssets({
      imageUrl: out.imageResult.url, fileName: `creative-${planId.slice(0, 8)}-ad${box.ad_index}-card${index + 1}`,
      userId, supabase, category: "general", sourceUrl: out.imageResult.url, generationPrompt: out.instruction || null,
    });
    if (!saved?.success || !saved?.data?.id) return;
    drawn.push({ index, asset_id: saved.data.id });
    await updateDraft(supabase, userId, planId, (cur) => ({
      creatives: (cur || []).map((c) => (c?.ad_index !== box.ad_index ? c : {
        ...c, carousel_drawn: [...(c.carousel_drawn || []).filter((d) => d.index !== index), { index, asset_id: saved.data.id }],
        ...(index === 0 && { carousel_look: { html: out.html || "" } }),
      })),
    }));
    await gate?.();
  };
  const out = await renderV2Carousel({ idea: boxCarouselIdea(box), brand, logoUrl, productUrls, facts, quotes, ctx, meter, done, onCard });
  return { cards: boundCards(written, drawn), drawn: drawn.length, failed: out.filter((c) => !c.imageResult?.ok).length };
}

/** What every card is drawn with, the same as the single-image build draws an ad (generateOneCreative). */
export async function carouselInputs({ supabase, userId, creativeCtx, productId = null }) {
  const [logoUrl, quotes, grounded] = await Promise.all([
    resolveBrandLogoUrl(supabase, userId).catch(() => null),
    loadCustomerQuotes(supabase, { userId }).catch(() => []),
    productId ? fetchProductGrounding(supabase, userId, productId).catch(() => null) : null,
  ]);
  return {
    brand: { name: creativeCtx?.business?.name || null, color: hexes(creativeCtx?.brand?.visual?.colors)?.[0] || null, fonts: fontFamilies(creativeCtx?.brand?.visual?.typography) },
    logoUrl, quotes, productUrls: grounded?.image_url ? [grounded.image_url] : [],
    facts: [creativeCtx?.product?.price_display, creativeCtx?.offer?.description].filter(Boolean),
  };
}
