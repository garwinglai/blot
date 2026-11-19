/**
 * make_ads (ONE BLOT prototype, see oneBlot.js): Blot decided WHAT each ad is in the conversation
 * (its angle, and exact words or picture notes only when the owner and Blot settled them), and
 * the ad writer decides HOW, on the full craft brief every campaign ad gets (CONCEPT_CRAFT_V2):
 * picture or layout, the image prompt, the words when none were settled. The truth check runs
 * inside the writer, with what the owner said in this chat as theirs to claim, so a false line is
 * rewritten before anything is drawn. All ads write and draw at once.
 *
 * ⚠️ NOT THE DESCRIBED-AD WRITER (dogfood 2026-10-27): that one draws exactly what it is told and
 * carries none of the craft, so Blot's one-line picture came back as a chat card floating over a
 * dark laptop and over a bare hand. Blot is the strategist, the writer is the art director.
 */
import { tool } from "ai";
import { z } from "zod";
import { AD_IMAGE_ASPECTS, DEFAULT_AD_IMAGE_ASPECT } from "@/lib/ads/creative/aspectRatio";
import { researchForAd } from "@/lib/ads/creative/v2/adProfile";
import { adWriterPrompt, writeAdIdeas } from "@/lib/ads/creative/v2/writeAdIdeas";
import { writeDescribedAd } from "@/lib/ads/creative/v3/describedAd";
import { wordsTheyAsked } from "@/lib/ads/creative/v3/askedWords";
import { chatIdeasSchema } from "@/lib/ads/creative/v2/ideaSchema";
import { ideasToOptions } from "@/lib/ads/creative/v2/ideasToMenu";
import { menuConcepts } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { meterFor } from "@/lib/billing/credits";
import { resolveAdProduct, productNotResolved } from "../imageTools/resolveAdProduct";
import { drawChatAds } from "../imageTools/makeChatAds";
import { chatAdProgress } from "../imageTools/chatAdProgress";
import { writerDeadline } from "../imageTools/turnClock";
import { chatAdResult, GENERATE_AD_INPUT } from "../imageTools/generateAdSchema";
import { ownerSaidInChat } from "../simple/ownerQuote";
import { ANGLE_FIELD } from "./oneBlot";

const MAX_ADS = 5;

const adSchema = z.object({
  angle: z.string().max(600).describe(ANGLE_FIELD),
  words: z.string().max(300).optional().describe("Exact words for the image, ONLY when you and the owner settled them in this chat. Leave off and the writer writes them."),
  picture: z.string().max(800).optional().describe("Anything agreed about the picture in this chat. Leave off and the writer designs it. For an exact ad: the owner's description, with every piece of text that goes on the image in quotes."),
  exact: z.boolean().optional().describe("True for an ad the OWNER described themselves (what it says and shows): it is made exactly as they described, nothing added. Put their description in picture and leave words off."),
});

/** What was settled for one ad: its angle and anything agreed about it, in one line. Pure. */
export function adBrief(ad) {
  const words = String(ad.words || "").trim();
  return [
    String(ad.angle || "").trim(),
    String(ad.picture || "").trim() ? `Agreed about the picture: ${String(ad.picture).trim()}` : null,
    words ? `The words on the image are exactly: "${words}".` : null,
  ].filter(Boolean).join(" ");
}

export { ownerSaidInChat };

/**
 * An ad the owner described goes to the described-ad writer, which makes exactly that and reads the
 * words off their quotes (wordsTheyAsked), as today's path does. ⚠️ Dogfood 2026-10-28: sent through
 * the craft writer, "AI that runs your meta ads" came back as "builds", and Blot's own note
 * "Chat input field text:" was set on the image.
 */
async function writeExactAd(ad, { research, ownerSaid, screen, meter, deadline }) {
  const description = String(ad.picture || ad.angle || "").trim();
  const words = await wordsTheyAsked(description, { meter });
  return writeDescribedAd({ research, description, words, screen, ownerSaid, meter, deadline });
}

/**
 * One ad on the full craft brief; agreed words are set back exactly after writing.
 * screen: the owner's screenshot goes in the ad, so the writer places it and never retells it.
 */
async function writeOneAd(ad, { research, ownerSaid, screen, meter, deadline }) {
  if (ad.exact) return writeExactAd(ad, { research, ownerSaid, screen, meter, deadline });
  const brief = adBrief(ad);
  // ⚠️ THE ANGLE IS BLOT'S AND THE OWNER'S, NOT THE OWNER'S WORDS (owner call 2026-11-04). It went in
  // as [THE OWNER ASKED] "in their words", so the writer could set Blot's summary on the image.
  // Their own words go in too (the angle is Blot's summary): a fact they stated wins over the file.
  const prompt = adWriterPrompt({ kind: "chat", research, productTitle: research?.sections?.product?.title || null, ownerAsked: ownerSaid, angles: [brief], count: 1, imageOnly: true, screen });
  const check = (o) => checkV2Concepts(menuConcepts(ideasToOptions(o.ads)), research, { offer: null, typed: brief });
  const { object, faults } = await writeAdIdeas({ prompt, schema: chatIdeasSchema(1, { copy: false }), check, research, ownerSaid, meter, repairs: 1, deadline });
  const words = String(ad.words || "").trim();
  return { idea: { ...object.ads[0], ...(words && { on_image_words: words }) }, checkThese: faults };
}

export function createMakeAdsTool(context) {
  return tool({
    description: "Draw the ads the owner chose, every one in a single call: each ad's angle, plus exact words or picture notes only where you and the owner settled them. "
      + "Blot's ad writer designs each one (the picture, and the words when none were settled), checks every claim against the business's facts and what the owner said here, and draws them side by side.",
    inputSchema: z.object({
      ads: z.array(adSchema).min(1).max(MAX_ADS),
      product_ids: z.array(z.string()).optional().describe("Catalog product UUIDs, when the ads are for a catalog product."),
      product_name: z.string().max(120).optional().describe("The product's name, when they named it and you have no id."),
      product_image_urls: z.array(z.string().url()).optional().describe("ONLY a photo of the product the owner attached this conversation."),
      screen_image_url: GENERATE_AD_INPUT.screen_image_url,
      aspect_ratio: z.enum(AD_IMAGE_ASPECTS).optional().describe("'4:5' portrait (default) or '1:1' when they ask for square."),
    }),
    execute: async ({ ads, product_ids, product_name, product_image_urls, screen_image_url, aspect_ratio }) => {
      // ⚠️ THE OWNER'S SCREENSHOT REACHES THE AD (2026-11-19). This tool had no field for it, so in plain
      // chat "make an ad showing this screen" came back with a screen the writer made up.
      const screenUrl = screen_image_url || null;
      const product = await resolveAdProduct(context, { productImageUrls: product_image_urls, productIds: product_ids, productName: product_name, screen: Boolean(screenUrl) })
        .catch((err) => ({ ok: false, error: "Couldn't look up the product.", suggestion: err?.message || "Try again in a moment." }));
      if (!product.ok) return JSON.stringify(productNotResolved(product));
      const progress = chatAdProgress(context, ads.length);
      try {
        const meter = meterFor(context, "creative", { comped: Boolean(context.comped) });
        const research = await researchForAd(context, product.productId);
        const ownerSaid = ownerSaidInChat(context.history, context.userMessage);
        const deadline = writerDeadline(context, { drawing: true });
        const written = await Promise.all(ads.map((ad) => writeOneAd(ad, { research, ownerSaid, screen: Boolean(screenUrl), meter, deadline })));
        progress.next?.();
        const drawn = await drawChatAds(context, { ideas: written.map((w) => w.idea), product, aspectRatio: AD_IMAGE_ASPECTS.includes(aspect_ratio) ? aspect_ratio : DEFAULT_AD_IMAGE_ASPECT, research, screenUrl });
        progress.settle?.(drawn);
        return JSON.stringify(chatAdResult({ ads: drawn, checkThese: written.flatMap((w) => w.checkThese) }));
      } catch (err) {
        progress.fail?.();
        return JSON.stringify({ error: "Couldn't make those ads.", suggestion: err?.message || "Try again in a moment." });
      }
    },
  });
}
