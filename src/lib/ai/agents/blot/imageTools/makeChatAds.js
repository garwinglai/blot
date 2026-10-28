/**
 * Ads made in chat, the way a campaign's are: the one writer (writeAdIdeas) writes them whole from
 * the business profile, choosing per ad a picture or a layout, and renderV2Creative draws them.
 *
 * ⚠️ THE CHAT NEVER WRITES THE AD (project_one_ad_writer). It passes what the owner said, the ad
 * they described if they did, and on a live campaign what the results say.
 *
 * ⚠️ PLAIN CHAT IS FREE CREATION (owner call 2026-10-02): no list of what was tested. Only a new
 * test on a live campaign reads the campaign's history (adsAlreadyMade), since testing something
 * new is the point there.
 */
import { adWriterPrompt, writeAdIdeas } from "@/lib/ads/creative/v2/writeAdIdeas";
import { chatIdeasSchema } from "@/lib/ads/creative/v2/ideaSchema";
import { ideaToConcept, ideasToOptions } from "@/lib/ads/creative/v2/ideasToMenu";
import { researchForAd } from "@/lib/ads/creative/v2/adProfile";
import { adsAlreadyMade, chatAdSummary } from "@/lib/ads/creative/v2/adsAlreadyMade";
import { renderV2Creative } from "@/lib/ads/creative/v2/render/renderV2Creative";
import { menuConcepts } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { checkV2Concepts, photoFaults } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { repeatsAnAd } from "@/lib/ads/creative/v2/repeatsAnAd";
import { judgeRepeats } from "@/lib/ads/creative/v2/sameBet";
import { offeredBefore } from "@/lib/ads/creative/v2/offeredBefore";
import { findAngles } from "@/lib/ads/creative/v2/findAngles";
import { saysTheSame } from "@/lib/ads/creative/v2/repeatsAnAd";
import { samePicture } from "@/lib/ads/creative/v2/reviseAd";
import { copiesReference, deviceInPhoto } from "@/lib/ads/creative/v2/reference/referenceBrief";
import { carouselIdeasSchema, asCarouselAd } from "@/lib/ads/creative/v2/carousel/carouselIdea";
import { checkCarousels } from "@/lib/ads/creative/v2/carousel/checkCarousel";
import { readOfferRecord } from "@/lib/ads/campaignFlow/offer/offerRecord";
import { recordCheckRejection } from "@/lib/ads/campaignFlow/checkRejections";
import { resolveBrandLogoUrl } from "@/lib/ads/creative/resolveBrandLogo";
import { loadCustomerQuotes } from "@/services/brand/businessFacts";
import { fontFamilies } from "@/lib/brand/fontFamilies";
import { meterFor } from "@/lib/billing/credits";
import { emitGeneratedImage } from "./emitGeneratedImage";
import { wordsTheyAsked } from "@/lib/ads/creative/v3/askedWords";
import { theirOwnWords } from "@/lib/ai/agents/blot/simple/ownerQuote";
import { writeDescribedAd } from "@/lib/ads/creative/v3/describedAd";

import { chatRenderBudget, writerDeadline } from "./turnClock";

export { CHAT_RENDER_BUDGET_MS, chatRenderBudget } from "./turnClock";

/** The kit's primary colour, however it was stored. Pure. */
export const primaryHex = (c) => c?.primary?.[0]?.hex || (Array.isArray(c) ? (c.find((x) => x?.role === "primary") || c[0])?.hex : null) || null;

// A test run (the chat trial script) sets comped: its cost is recorded and charged to nobody.
const meterOf = (context) => (kind) => meterFor(context, kind, { comped: Boolean(context.comped) });

/**
 * ⚠️ A NEW TAKE ON AN AD THE CAMPAIGN HAS (2026-10-05): the owner chose its argument, so only its
 * words and its picture have to be new. Pure.
 */
// Every ad already arguing that angle counts (live check 2026-10-05: Ads 3 and 4 both argued it,
// and leaving out only Ad 3 still sent the argument back, so the writer switched to another one).
export function sameTake(ideas = [], ads = null) {
  const list = (Array.isArray(ads) ? ads : ads ? [ads] : []).filter(Boolean);
  return ideas.flatMap((idea, i) => {
    const words = list.find((ad) => ad.words && idea?.on_image_words && saysTheSame(idea.on_image_words, ad.words));
    const picture = list.find((ad) => ad.picture && samePicture(ad.picture, idea?.picture).length);
    return [
      ...(words ? [`Idea ${i + 1} says what an ad on this argument already says ("${words.words}"): same argument, new words.`] : []),
      ...(picture ? [`Idea ${i + 1} shows the picture an ad on this argument already shows: same argument, a new picture.`] : []),
    ];
  });
}

/** The set without ideas that repeat an ad already made, when any are left. Pure. */
export function withoutRepeats(object, alreadyMade = []) {
  const ads = (object?.ads || []).filter((idea) => !repeatsAnAd([idea], alreadyMade).length);
  return ads.length && ads.length < (object?.ads || []).length ? { ...object, ads } : object;
}

/** One written idea as the ad renderV2Creative draws. Pure. */
export function ideaToAd(idea) {
  const concept = ideaToConcept(idea);
  return { label: idea.argument, buyer_reason: idea.why, hook: concept.hook, design: concept.design, headline: idea.headline, primary_text: idea.primary_text, description: idea.description, cta: concept.draft.cta };
}

/**
 * Writes ideas with the one writer: "ideas" (a range to pick from) or "chat" (ads to draw now).
 * @returns {Promise<{ ideas: object[], checkThese: string[], research: object }>}
 */
export async function writeChatIdeas(context, { product, kind = "chat", ownerSaid = null, resultsSay = null, count = 1, alreadyMade: given = null, copy = true, reference = null, screen = false, carousel = false, newTakeOf = null }) {
  // `given`: the draft's own ads, when the ideas are for a campaign being built (a different bet
  // from each). Otherwise only a live campaign's history counts; plain chat reads none.
  // A new take and a picked ad made a carousel keep their argument, and a reference sets the ad,
  // so only fresh bets read what the owner has seen.
  const fresh = !newTakeOf && !reference && !carousel;
  const [research, alreadyMade, offered] = await Promise.all([
    researchForAd(context, product.productId),
    given || (context.activeCampaignId ? adsAlreadyMade(context) : []),
    fresh ? offeredBefore(context, { productId: product.productId }) : [],
  ]);
  const offer = readOfferRecord(context.conversation, { productId: product.productId });
  const typed = ownerSaid || "";
  const productTitle = research?.sections?.product?.title || product.title;
  const meter = meterOf(context)("creative");
  // Fresh bets are found from the buyer before the writer reads the facts (findAngles.js).
  const angles = fresh ? await findAngles({ research, count, ownerAsked: typed, offered, alreadyMade, resultsSay, meter }) : null;
  const prompt = adWriterPrompt({
    kind, research, productTitle,
    offer, ownerAsked: typed, count, alreadyMade, resultsSay, imageOnly: !copy, reference, screen, carousel, offered, angles,
  });
  // A carousel is one ad with cards: each card gets one ad's checks, and the set is held together.
  const check = carousel ? (o) => [...checkCarousels(o.ads, research, { offer: offer?.offer?.text || null, typed }), ...repeatsAnAd(o.ads, alreadyMade)] : (o) => [
    ...checkV2Concepts(menuConcepts(ideasToOptions(o.ads)), research, { offer: offer?.offer?.text || null, typed }),
    ...repeatsAnAd(o.ads, alreadyMade),
    ...copiesReference(o.ads, reference?.read),
    ...deviceInPhoto(o.ads, screen),
    ...sameTake(o.ads, newTakeOf),
  ];
  // Ideas for a campaign's ad must be new bets; a reworded repeat takes judgment (sameBet.js).
  const judge = alreadyMade.length ? (o) => judgeRepeats(o.ads, alreadyMade, { meter }) : null;
  const written = await writeAdIdeas({ prompt, schema: carousel ? carouselIdeasSchema(count) : chatIdeasSchema(count, { copy }), check, judge, research, meter, repairs: 1, deadline: writerDeadline(context, { drawing: kind !== "ideas" }) });
  const { firstFaults } = written;
  // ⚠️ AN IDEA STILL RE-ARGUING ONE OF THE CAMPAIGN'S ADS IS NEVER OFFERED (dogfood 2026-10-05: Ad 2
  // came back as idea 3 for Ad 3). The rest are offered. Ads written to build (kind "chat") each fill
  // a box by position, so they all stay, a fault reported.
  const object = kind === "ideas" ? withoutRepeats(written.object, alreadyMade) : written.object;
  const faults = object === written.object ? written.faults : check(object);
  if (firstFaults.length) {
    await recordCheckRejection({ supabase: context.supabase, userId: context.userId, conversationId: context.conversationId, conversation: context.conversation, tool: `ad_writer:${kind}`, errors: firstFaults }).catch(() => {});
  }
  // A device still in the photo, or a photo that shows less than its picture, is the drawing's to
  // live with, not a line the owner can check.
  const forDrawing = new Set([...deviceInPhoto(object.ads, screen), ...(carousel ? [] : photoFaults(menuConcepts(ideasToOptions(object.ads))))]);
  const ideas = carousel ? object.ads.map(asCarouselAd) : object.ads;
  return { ideas, checkThese: faults.filter((f) => !forDrawing.has(f)), research };
}

/** Draws written ideas side by side, each saved to the chat as its own card. */
export async function drawChatAds(context, { ideas, product, aspectRatio, research = null, reference = null, screenUrl = null }) {
  const meter = meterOf(context);
  const kit = context.brandKit || {};
  const [profile, logoUrl, quotes] = await Promise.all([
    research || researchForAd(context, product.productId),
    resolveBrandLogoUrl(context.supabase, context.userId).catch(() => null),
    loadCustomerQuotes(context.supabase, { userId: context.userId }).catch(() => []),
  ]);
  const offer = readOfferRecord(context.conversation, { productId: product.productId });
  const brand = { name: kit.business_name || null, color: primaryHex(kit.colors), fonts: fontFamilies(kit.typography) };
  const facts = [profile?.sections?.product?.price_display, offer?.offer?.text].filter(Boolean);
  return Promise.all(ideas.map(async (idea) => {
    const ad = ideaToAd(idea);
    try {
      const out = await renderV2Creative({
        ad, brand, logoUrl, productUrls: product.productUrls, facts, quotes,
        ctx: context, aspectRatio, meter: meter("image"), budgetMs: chatRenderBudget(context), reference, screenUrl, person: Boolean(product.person), research: profile,
      });
      if (!out.imageResult?.ok || !out.imageResult.url) return { entry: null, idea, ad, error: out.imageResult?.error || "The picture didn't render." };
      const entry = await emitGeneratedImage({
        ctx: context, sourceUrl: out.imageResult.url, derivationType: "generated",
        prompt: chatAdSummary(idea), generationPrompt: out.instruction,
        sourceImageUrl: product.productUrls[0] || null, width: out.imageResult.width, height: out.imageResult.height, renderLog: out.log || null,
      });
      // A measured fault still on the picture after its redraws is said, not shipped silently.
      return { entry, idea, ad, stillOff: out.overflow || [] };
    } catch (err) {
      return { entry: null, idea, ad, error: err?.message || "The picture didn't render." };
    }
  }));
}

/**
 * ⚠️ AN AD THE OWNER DESCRIBED IS MADE EXACTLY, AND DESIGNED (owner calls 2026-10-10, 2026-10-11).
 * The writer makes that one ad, nothing of Blot's added, with only the words they wrote, and builds
 * it as a picture or a layout. Dogfood 2026-10-10: "a child grabbing an UNREAL from a basket" came
 * back with a headline, a kicker, a pill, body copy and a logo. Sent straight to the image model, a
 * split ad came back as a generic AI ad. What the facts do not support in their words is said.
 */
// On a live campaign it runs, so it gets copy; in plain chat it is an image (owner call 2026-10-02).
async function makeDescribedAds(context, { product, description, count, aspectRatio, progress, screenUrl }) {
  const meter = meterOf(context)("creative");
  const [research, words] = await Promise.all([researchForAd(context, product.productId), wordsTheyAsked(description, { meter })]);
  const offer = readOfferRecord(context.conversation, { productId: product.productId });
  const { idea, checkThese } = await writeDescribedAd({ research, description, words, copy: Boolean(context.activeCampaignId), offer: offer?.offer?.text || null, screen: Boolean(screenUrl), meter, deadline: writerDeadline(context, { drawing: true }) });
  progress?.next?.();
  const ads = await drawChatAds(context, { ideas: Array.from({ length: count }, () => idea), product, aspectRatio, research, screenUrl });
  return { ads, checkThese, askAfter: words === null ? DESCRIBED_ASK : null };
}

const DESCRIBED_ASK = "This is their ad as they described it, with nothing added and no words on it, since they wrote none. Ask in one short line whether they want a line on it.";

/**
 * Writes (unless the ideas were already offered and picked) and draws.
 * @returns {Promise<{ ads: { entry: object|null, idea: object, ad: object, error?: string }[], checkThese: string[] }>}
 */
export async function makeChatAds(context, { product, ideas = null, ownerSaid, picture = null, resultsSay = null, count = 1, aspectRatio, progress = null, reference = null, screenUrl = null }) {
  if (picture && !ideas?.length && !reference) {
    return makeDescribedAds(context, { product, description: theirOwnWords(context.history, picture), count, aspectRatio, progress, screenUrl });
  }
  const written = ideas?.length ? { ideas, checkThese: [], research: null } : await writeChatIdeas(context, { product, ownerSaid, resultsSay, count, copy: Boolean(context.activeCampaignId), reference, screen: Boolean(screenUrl) });
  progress?.next?.();
  const ads = await drawChatAds(context, { ideas: written.ideas, product, aspectRatio, research: written.research, reference, screenUrl });
  return { ads, checkThese: written.checkThese };
}
