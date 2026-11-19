/**
 * make_ads tool: an ad asked for in chat, as a new test on a live campaign (generate here, then
 * add_ad_to_campaign pushes it on the owner's go-ahead) or in a chat with a campaign in play.
 *
 * ⚠️ BLOT DECIDES THE ANGLE, THE WRITER MAKES THE AD (one angle engine, owner call 2026-10-30). The
 * chat talks the angles through (ANGLE_THINKING in oneBlot.js), and passes
 * the ones chosen. makeChatAds writes each on the v2 road (its picture, words and copy) and the
 * image model draws it. On a live campaign the writer also reads the campaign's history, so the ad is a new test.
 * There is no words gate: the writer writes the words, the owner sees the finished ad, and nothing
 * reaches Meta without add_ad_to_campaign's approval. `owner_said` stays a quote, not a checkbox.
 */
import { tool } from "ai";
import { z } from "zod";
import { AD_IMAGE_ASPECTS, DEFAULT_AD_IMAGE_ASPECT } from "@/lib/ads/creative/aspectRatio";
import { MAX_CHAT_ADS } from "@/lib/ads/creative/v2/ideaSchema";
import { resolveAdProduct, productNotResolved } from "./resolveAdProduct";
import { makeChatAds } from "./makeChatAds";
import { chatAdProgress } from "./chatAdProgress";
import { GENERATE_AD_INPUT, ASK_FIRST, chatAdResult, QUOTES_LIVE_WITH_THE_WRITER } from "./generateAdSchema";
import { loadCustomerQuotes } from "@/services/brand/businessFacts";

const NO_ANGLE = "Pass angles: the one you and the owner settled for each ad, as you discussed it. "
  + "On 'you pick', pass the angle you would bet on. Leave it off only for an ad the owner described (picture).";

/** What the writer reads as the owner's ask: their words, then a picture agreed in chat. Pure. */
export function writerAsk(ownerSaid, picture) {
  const agreed = String(picture || "").trim();
  return [String(ownerSaid || "").trim(), agreed ? `Agreed about the picture: ${agreed}` : null].filter(Boolean).join(". ");
}

export function createGenerateAdTool(context) {
  return tool({
    description:
      "Make finished ads: the picture, the words on it, and the copy. You decide the angle with the owner "
      + "and pass it (angles, one per ad); Blot's ad writer writes the words and designs the picture, so you never write those yourself. "
      + "Pass owner_said (a quote of what the owner said). An ad the owner described themselves goes in picture, in their words, "
      + "with no angles. When you shaped their own idea with them and they said go, pass its angle and, in picture, the scene and "
      + "any agreed line in quotes, exactly as settled. On a live "
      + "campaign the writer reads what the campaign has tested, so the ad is a new test: generate here, then once they okay it, call "
      + "add_ad_to_campaign with the image id and the copy this returns. For their own background "
      + "picture use edit_image with action compose; to copy a reference ad use make_ads with action copy_reference; to change an image use edit_image."
      + QUOTES_LIVE_WITH_THE_WRITER,
    inputSchema: z.object(GENERATE_AD_INPUT),
    execute: async ({ product_image_urls, product_ids, product_name, screen_image_url, angles, owner_said, picture, results_say, count, aspect_ratio }) => {
      if (!owner_said?.trim()) return JSON.stringify({ error: "needs_owner_input", do_this_next: ASK_FIRST });
      const chosen = (angles || []).map((a) => String(a || "").trim()).filter(Boolean);
      const described = !chosen.length && Boolean(picture?.trim());
      if (!chosen.length && !described) return JSON.stringify({ error: "needs_angle", do_this_next: NO_ANGLE });
      const aspectRatio = AD_IMAGE_ASPECTS.includes(aspect_ratio) ? aspect_ratio : DEFAULT_AD_IMAGE_ASPECT;
      const n = chosen.length || Math.min(Math.max(Number(count) || 1, 1), MAX_CHAT_ADS);
      // ⚠️ A SCREENSHOT IS PLACED, NEVER REPAINTED (migration item 4, 2026-10-03): it went to the old
      // art director, which redrew it. The image model gets it named as the screen to show as it is.
      const screenUrl = screen_image_url || null;
      // Resolved before any spinner shows: no product is a question, not a failed ad.
      const product = await resolveAdProduct(context, { productImageUrls: product_image_urls, productIds: product_ids, productName: product_name, screen: Boolean(screenUrl) })
        .catch((err) => ({ ok: false, error: "Couldn't look up the product.", suggestion: err?.message || "Try again in a moment." }));
      if (!product.ok) return JSON.stringify(productNotResolved(product));
      const progress = chatAdProgress(context, n);
      try {
        const made = described
          ? await makeChatAds(context, { product, ownerSaid: owner_said, picture, resultsSay: results_say || null, count: n, aspectRatio, progress, screenUrl })
          : await makeChatAds(context, { product, angles: chosen, ownerSaid: writerAsk(owner_said, picture), resultsSay: results_say || null, aspectRatio, progress, screenUrl });
        progress.settle(made.ads);
        const quotes = await loadCustomerQuotes(context.supabase, { userId: context.userId }).then((q) => q.length).catch(() => null);
        return JSON.stringify(chatAdResult({ ...made, quotes }));
      } catch (err) {
        progress.fail();
        return JSON.stringify({ error: "Couldn't make that ad.", suggestion: err?.message || "Try again in a moment." });
      }
    },
  });
}
