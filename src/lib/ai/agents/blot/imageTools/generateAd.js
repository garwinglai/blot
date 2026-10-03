/**
 * generate_ad tool: an ad asked for in chat, in plain chat or as a new test on a live campaign
 * (generate here, then propose_creative pushes it on the owner's go-ahead).
 *
 * ⚠️ CREATIVE V2, THE SAME ROAD AS A CAMPAIGN'S ADS (owner call 2026-10-02). The chat used to write
 * the angle and the words itself and the old art director drew them. Now the chat passes what the
 * owner said (and their picture, if they described one) and makeChatAds writes and draws the ad.
 *
 * ⚠️ ONE LIGHT QUESTION, THEN THE AD (owner call 2026-10-02). The words gate (text_owner_said) is
 * gone: the writer writes the words, so the chat has none to show first. The owner sees the
 * finished ad, and nothing reaches Meta without propose_creative's approval. `owner_said` stays as
 * a quote rather than a checkbox: a quote has to come from a real reply.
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

export function createGenerateAdTool(context) {
  return tool({
    description:
      "Make a finished ad: the picture, the words on it, and its copy. Blot's ad writer writes it from "
      + "what it knows about the business and the ads already made, so it is a new bet; you never write "
      + "the angle or the words yourself. Pass owner_said (a quote of what the owner said about this ad) "
      + "and, only if they described a picture, `picture` in their words. Use it when they ask for an ad "
      + "in chat, and for a new creative on a live campaign: generate here, then once they okay it, call "
      + "propose_creative with the image id and the copy this returns. For their own background "
      + "picture use compose_images; to copy a reference ad use replicate_ad; to change an image use edit_image.",
    inputSchema: z.object(GENERATE_AD_INPUT),
    execute: async ({ product_image_urls, product_ids, product_name, screen_image_url, owner_said, picture, results_say, count, aspect_ratio }) => {
      if (!product_image_urls?.length && !product_ids?.length && !product_name?.trim() && !screen_image_url && !context?.brandKit?.business_name) {
        return JSON.stringify({ error: "I need to know what the ad is of.", suggestion: "Pass the catalog product's id, or an image the owner attached." });
      }
      if (!owner_said?.trim()) return JSON.stringify({ error: "needs_owner_input", do_this_next: ASK_FIRST });
      const aspectRatio = AD_IMAGE_ASPECTS.includes(aspect_ratio) ? aspect_ratio : DEFAULT_AD_IMAGE_ASPECT;
      const n = Math.min(Math.max(Number(count) || 1, 1), MAX_CHAT_ADS);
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
        const made = await makeChatAds(context, { product, ownerSaid: owner_said, picture: picture || null, resultsSay: results_say || null, count: n, aspectRatio, progress });
        progress.settle(made.ads);
        return JSON.stringify(chatAdResult(made));
      } catch (err) {
        progress.fail();
        return JSON.stringify({ error: "Couldn't make that ad.", suggestion: err?.message || "Try again in a moment." });
      }
    },
  });
}
