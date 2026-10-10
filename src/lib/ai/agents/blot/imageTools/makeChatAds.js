/**
 * Ads made in chat, the way a campaign's are (creative v2): the one writer (writeAdIdeas) writes
 * them whole from the business profile, a picture the owner described is read (drawOwnerPicture)
 * and put on, and renderV2Creative draws them.
 *
 * ⚠️ THE CHAT NEVER WRITES THE AD (project_one_ad_writer). It passes what the owner said, their
 * picture if they described one, and on a live campaign what the results say.
 *
 * ⚠️ PLAIN CHAT IS FREE CREATION (owner call 2026-10-02): no list of what was tested. Only a new
 * test on a live campaign reads the campaign's history (adsAlreadyMade), since testing something
 * new is the point there.
 */
import { adWriterPrompt, writeAdIdeas } from "@/lib/ads/creative/v2/writeAdIdeas";
import { chatIdeasSchema } from "@/lib/ads/creative/v2/ideaSchema";
import { ideaToConcept, ideasToOptions } from "@/lib/ads/creative/v2/ideasToMenu";
import { drawOwnerPicture } from "@/lib/ads/creative/v2/drawOwnerPicture";
import { withOwnerPicture } from "@/lib/ads/creative/v2/ownerPicture";
import { researchForAd } from "@/lib/ads/creative/v2/adProfile";
import { adsAlreadyMade, chatAdSummary } from "@/lib/ads/creative/v2/adsAlreadyMade";
import { renderV2Creative } from "@/lib/ads/creative/v2/render/renderV2Creative";
import { menuConcepts } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { repeatsAnAd } from "@/lib/ads/creative/v2/repeatsAnAd";
import { judgeRepeats } from "@/lib/ads/creative/v2/sameBet";
import { offeredBefore } from "@/lib/ads/creative/v2/offeredBefore";
import { promptOnPickedBets } from "@/lib/ads/creative/v2/pickBets";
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

// The writer (~20-40s) and the reply share the turn's 300s with the drawing.
export const CHAT_RENDER_BUDGET_MS = 150000;
const TURN_MS = 300000;
const REPLY_RESERVE_MS = 60000;
const MOST_RENDER_MS = 190000;

/**
 * ⚠️ THE DRAWING GETS WHAT IS LEFT OF THE TURN (reference trial 2026-10-03). A fixed 150s shipped a
 * Blot reference ad with its headline under a card when the next layout would have fit: the read
 * and the writer had been quick. A slow writer, the other way, left 150s too much. A run with no
 * turn (a trial script) keeps 150s. Pure.
 */
export function chatRenderBudget(ctx, now = Date.now()) {
  if (!ctx?.turnStartedAt) return CHAT_RENDER_BUDGET_MS;
  return Math.max(0, Math.min(MOST_RENDER_MS, TURN_MS - (now - ctx.turnStartedAt) - REPLY_RESERVE_MS));
}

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

/** One written idea as the ad renderV2Creative draws, with the owner's picture on it when they described one. */
export async function ideaToAd(idea, { picture = null, meter = null } = {}) {
  let concept = ideaToConcept(idea);
  if (picture) concept = withOwnerPicture(concept, picture, await drawOwnerPicture({ ...concept, angle: idea.argument }, picture, { meter }));
  return { label: idea.argument, buyer_reason: idea.why, hook: concept.hook, design: concept.design, headline: idea.headline, primary_text: idea.primary_text, description: idea.description, cta: concept.draft.cta };
}

/**
 * Writes ideas with the one writer: "ideas" (a range to pick from) or "chat" (ads to draw now).
 * @returns {Promise<{ ideas: object[], checkThese: string[], research: object }>}
 */
export async function writeChatIdeas(context, { product, kind = "chat", ownerSaid = null, picture = null, resultsSay = null, count = 1, alreadyMade: given = null, copy = true, reference = null, screen = false, carousel = false, newTakeOf = null }) {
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
  const typed = [ownerSaid, picture].filter(Boolean).join(" ");
  const productTitle = research?.sections?.product?.title || product.title;
  const meter = meterOf(context)("creative");
  // ⚠️ WHEN BLOT CHOOSES WHAT AN AD ARGUES, THE BETS ARE PICKED FIRST (pickBets.js): ideas to pick
  // from, and an ad the owner said nothing about ("you pick", an added ad, a blank box). If the
  // picking fails, it is written as before.
  const choose = fresh && (kind === "ideas" || (kind === "chat" && !typed));
  const picked = choose
    ? await promptOnPickedBets({ research, productTitle, offer, ownerAsked: typed, count, alreadyMade, offered, resultsSay, imageOnly: !copy }, { meter })
    : null;
  const prompt = picked || adWriterPrompt({
    kind, research, productTitle,
    offer, ownerAsked: typed, count, alreadyMade, resultsSay, imageOnly: !copy, reference, screen, carousel, offered,
  });
  // ⚠️ A DESCRIBED PICTURE REPLACES THE WRITER'S (withOwnerPicture), so a check on the writer's
  // picture judges nothing that runs. Trial 2026-10-02: the owner's own line, set as they asked and
  // also in their picture, was flagged "said twice" and the owner was told to check a line that was fine.
  const asDrawn = (c) => (picture ? { ...c, design: { ...c.design, picture: null } } : c);
  // A carousel is one ad with cards: each card gets one ad's checks, and the set is held together.
  const check = carousel ? (o) => [...checkCarousels(o.ads, research, { offer: offer?.offer?.text || null, typed }), ...repeatsAnAd(o.ads, alreadyMade)] : (o) => [
    ...checkV2Concepts(menuConcepts(ideasToOptions(o.ads)).map(asDrawn), research, { offer: offer?.offer?.text || null, typed, photoOptional: Boolean(reference) }),
    ...repeatsAnAd(o.ads, alreadyMade),
    ...copiesReference(o.ads, reference?.read),
    ...deviceInPhoto(o.ads, screen),
    ...sameTake(o.ads, newTakeOf),
  ];
  // Ideas for a campaign's ad must be new bets; a reworded repeat takes judgment (sameBet.js).
  const judge = alreadyMade.length ? (o) => judgeRepeats(o.ads, alreadyMade, { meter }) : null;
  const written = await writeAdIdeas({ prompt, schema: carousel ? carouselIdeasSchema(count) : chatIdeasSchema(count, { copy }), check, judge, meter, repairs: 1 });
  const { firstFaults } = written;
  // ⚠️ AN IDEA STILL RE-ARGUING ONE OF THE CAMPAIGN'S ADS IS NEVER OFFERED (dogfood 2026-10-05: Ad 2
  // came back as idea 3 for Ad 3). The rest are offered. Ads written to build (kind "chat") each fill
  // a box by position, so they all stay, a fault reported.
  const object = kind === "ideas" ? withoutRepeats(written.object, alreadyMade) : written.object;
  const faults = object === written.object ? written.faults : check(object);
  if (firstFaults.length) {
    await recordCheckRejection({ supabase: context.supabase, userId: context.userId, conversationId: context.conversationId, conversation: context.conversation, tool: `ad_writer:${kind}`, errors: firstFaults }).catch(() => {});
  }
  // A device still in the photo is the drawing's to live with, not a line the owner can check.
  const forDrawing = new Set(deviceInPhoto(object.ads, screen));
  const ideas = carousel ? object.ads.map(asCarouselAd) : object.ads;
  return { ideas, checkThese: faults.filter((f) => !forDrawing.has(f)), research };
}

/** Draws written ideas side by side, each saved to the chat as its own card. */
export async function drawChatAds(context, { ideas, product, picture = null, aspectRatio, research = null, reference = null, screenUrl = null }) {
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
    const ad = await ideaToAd(idea, { picture, meter: meter("creative") });
    try {
      const out = await renderV2Creative({
        ad, brand, logoUrl, productUrls: product.productUrls, facts, quotes,
        ctx: context, aspectRatio, meter: meter("image"), budgetMs: chatRenderBudget(context), reference, screenUrl, person: Boolean(product.person),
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
 * Writes (unless the ideas were already offered and picked) and draws.
 * @returns {Promise<{ ads: { entry: object|null, idea: object, ad: object, error?: string }[], checkThese: string[] }>}
 */
export async function makeChatAds(context, { product, ideas = null, ownerSaid, picture = null, resultsSay = null, count = 1, aspectRatio, progress = null, reference = null, screenUrl = null }) {
  const written = ideas?.length ? { ideas, checkThese: [], research: null } : await writeChatIdeas(context, { product, ownerSaid, picture, resultsSay, count, copy: Boolean(context.activeCampaignId), reference, screen: Boolean(screenUrl) });
  progress?.next?.();
  const ads = await drawChatAds(context, { ideas: written.ideas, product, picture, aspectRatio, research: written.research, reference, screenUrl });
  return { ads, checkThese: written.checkThese };
}
