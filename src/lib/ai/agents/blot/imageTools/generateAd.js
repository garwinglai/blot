/**
 * generate_ad tool: an ad asked for in chat, in plain chat or as a new test on a live campaign
 * (generate here, then propose_creative pushes it on the owner's go-ahead).
 *
 * ⚠️ CREATIVE V2, THE SAME ROAD AS A CAMPAIGN'S ADS (owner call 2026-10-02). The chat used to write
 * the angle and the words itself and the old art director drew them. Now the chat passes what the
 * owner said (and their picture, if they described one) and makeChatAds writes and draws the ad.
 *
 * ⚠️ OUTSIDE A CAMPAIGN IT IS FREE CREATION (owner call 2026-10-02): propose_ad_ideas offers a few
 * angles, and a pick (idea_numbers) is drawn exactly as offered. "You pick" writes one with nothing
 * about what was tested. On a live campaign the writer reads the campaign's history instead.
 * There is no words gate: the writer writes the words, the owner sees the finished ad, and nothing
 * reaches Meta without propose_creative's approval. `owner_said` stays a quote, not a checkbox.
 *
 * ⚠️ A SCREEN PICTURE STILL GOES THE OLD WAY until reference images move (migration item 4).
 */
import { tool } from "ai";
import { z } from "zod";
import { AD_IMAGE_ASPECTS, DEFAULT_AD_IMAGE_ASPECT } from "@/lib/ads/creative/aspectRatio";
import { MAX_CHAT_ADS } from "@/lib/ads/creative/v2/ideaSchema";
import { generateAdImage } from "./generateAdImage";
import { resolveAdProduct } from "./resolveAdProduct";
import { makeChatAds } from "./makeChatAds";
import { chatAdProgress } from "./chatAdProgress";
import { GENERATE_AD_INPUT, ASK_FIRST, chatAdResult } from "./generateAdSchema";
import { readChatAdIdeas, pickIdeas } from "@/lib/ads/creative/v2/chatAdIdeas";

export function createGenerateAdTool(context) {
  return tool({
    description:
      "Make finished ads: the picture, the words on it, and the copy. Draws the ideas the owner picked "
      + "from propose_ad_ideas (idea_numbers), or has Blot's ad writer write one when they said what they "
      + "want or 'you pick'; you never write the angle or the words yourself. Pass owner_said (a quote of "
      + "what the owner said) and, only if they described a picture, `picture` in their words. On a live "
      + "campaign the writer reads what the campaign has tested, so the ad is a new test: generate here, then once they okay it, call "
      + "propose_creative with the image id and the copy this returns. For their own background "
      + "picture use compose_images; to copy a reference ad use replicate_ad; to change an image use edit_image.",
    inputSchema: z.object(GENERATE_AD_INPUT),
    execute: async ({ product_image_urls, product_ids, product_name, screen_image_url, idea_numbers, owner_said, picture, results_say, count, aspect_ratio }) => {
      // A picked idea is drawn exactly as it was offered, for the product it was written for.
      const offered = idea_numbers?.length ? readChatAdIdeas(context?.conversation) : null;
      const picked = offered ? pickIdeas(offered.ideas, idea_numbers) : null;
      if (offered && !picked.length) {
        return JSON.stringify({ error: "Those ideas aren't on record any more.", suggestion: "Call propose_ad_ideas to offer a fresh set." });
      }
      if (offered && !product_ids?.length && offered.productId) product_ids = [offered.productId];
      if (!product_image_urls?.length && !product_ids?.length && !product_name?.trim() && !screen_image_url && !context?.brandKit?.business_name) {
        return JSON.stringify({ error: "I need to know what the ad is of.", suggestion: "Pass the catalog product's id, or an image the owner attached." });
      }
      if (!owner_said?.trim()) return JSON.stringify({ error: "needs_owner_input", do_this_next: ASK_FIRST });
      const aspectRatio = AD_IMAGE_ASPECTS.includes(aspect_ratio) ? aspect_ratio : DEFAULT_AD_IMAGE_ASPECT;
      const n = picked?.length || Math.min(Math.max(Number(count) || 1, 1), MAX_CHAT_ADS);
      const progress = chatAdProgress(context, n);
      try {
        if (screen_image_url) {
          const gen = await generateAdImage(context, { productImageUrls: product_image_urls, productIds: product_ids, productName: product_name || null, angle: { label: owner_said.slice(0, 80) }, scene: picture || null, aspectRatio, screenImageUrl: screen_image_url });
          if (!gen.ok) { progress.fail(); return JSON.stringify({ error: gen.error, suggestion: gen.suggestion }); }
          progress.finish();
          return JSON.stringify({ generated_images: [gen.entry] });
        }
        const product = await resolveAdProduct(context, { productImageUrls: product_image_urls, productIds: product_ids, productName: product_name });
        if (!product.ok) { progress.fail(); return JSON.stringify({ error: product.error, suggestion: product.suggestion }); }
        const made = await makeChatAds(context, { product, ideas: picked, ownerSaid: owner_said, picture: picture || null, resultsSay: results_say || null, count: n, aspectRatio, progress });
        progress.settle(made.ads);
        return JSON.stringify(chatAdResult(made));
      } catch (err) {
        progress.fail();
        return JSON.stringify({ error: "Couldn't make that ad.", suggestion: err?.message || "Try again in a moment." });
      }
    },
  });
}
