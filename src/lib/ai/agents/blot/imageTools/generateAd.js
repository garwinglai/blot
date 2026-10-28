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
 */
import { chatAdSummary } from "@/lib/ads/creative/v2/adsAlreadyMade";
import { tool } from "ai";
import { z } from "zod";
import { AD_IMAGE_ASPECTS, DEFAULT_AD_IMAGE_ASPECT } from "@/lib/ads/creative/aspectRatio";
import { MAX_CHAT_ADS } from "@/lib/ads/creative/v2/ideaSchema";
import { resolveAdProduct, productNotResolved } from "./resolveAdProduct";
import { makeChatAds } from "./makeChatAds";
import { chatAdProgress } from "./chatAdProgress";
import { GENERATE_AD_INPUT, ASK_FIRST, chatAdResult, QUOTES_LIVE_WITH_THE_WRITER } from "./generateAdSchema";
import { loadCustomerQuotes } from "@/services/brand/businessFacts";
import { readChatAdIdeas, pickIdeas } from "@/lib/ads/creative/v2/chatAdIdeas";

/**
 * What the writer reads for picked ideas the owner changed or mixed: their change, then each idea to
 * start from. `combine`: the ideas become ONE ad (owner call 2026-10-26: "mix 1 and 3" made two). Pure.
 */
export function changedPick(picked, change, { combine = false } = {}) {
  const from = picked.map((idea) => `${chatAdSummary(idea)}. Picture: ${idea.picture}`).join(" / ");
  const said = String(change || "").trim();
  if (combine && picked.length > 1) return `${said ? `${said}. ` : ""}Make ONE ad that combines these ideas: it keeps something you can see or read from every one of them (an argument, a setting, a line), joined into a single argument and picture. ${from}`;
  return `${said}. Start from ${picked.length === 1 ? "this idea" : "these ideas, one ad each"}: ${from}`;
}

export function createGenerateAdTool(context) {
  return tool({
    description:
      "Make finished ads: the picture, the words on it, and the copy. Draws the ideas the owner picked "
      + "from propose_ad_ideas (idea_numbers), or has Blot's ad writer write one when they said what they "
      + "want or 'you pick'; you never write the angle or the words yourself. Pass owner_said (a quote of "
      + "what the owner said) and, only if they described a picture, `picture` in their words. When you shaped "
      + "their own idea with them and they said go, `picture` is the ad you agreed: the scene and any agreed line "
      + "in quotes, exactly as settled, since that version is theirs now. On a live "
      + "campaign the writer reads what the campaign has tested, so the ad is a new test: generate here, then once they okay it, call "
      + "propose_creative with the image id and the copy this returns. For their own background "
      + "picture use compose_images; to copy a reference ad use replicate_ad; to change an image use edit_image."
      + QUOTES_LIVE_WITH_THE_WRITER,
    inputSchema: z.object(GENERATE_AD_INPUT),
    execute: async ({ product_image_urls, product_ids, product_name, screen_image_url, idea_numbers, owner_said, picture, change, combine, results_say, count, aspect_ratio }) => {
      // A picked idea is drawn exactly as it was offered, for the product it was written for.
      const offered = idea_numbers?.length ? readChatAdIdeas(context?.conversation) : null;
      const picked = offered ? pickIdeas(offered.ideas, idea_numbers) : null;
      if (offered && !picked.length) {
        return JSON.stringify({ error: "Those ideas aren't on record any more.", suggestion: "Call propose_ad_ideas to offer a fresh set." });
      }
      if (offered && !product_ids?.length && offered.productId) product_ids = [offered.productId];
      if (!owner_said?.trim()) return JSON.stringify({ error: "needs_owner_input", do_this_next: ASK_FIRST });
      const aspectRatio = AD_IMAGE_ASPECTS.includes(aspect_ratio) ? aspect_ratio : DEFAULT_AD_IMAGE_ASPECT;
      const mixed = Boolean(combine) && picked?.length > 1;
      const n = mixed ? 1 : picked?.length || Math.min(Math.max(Number(count) || 1, 1), MAX_CHAT_ADS);
      // ⚠️ A SCREENSHOT IS PLACED, NEVER REPAINTED (migration item 4, 2026-10-03): it went to the old
      // art director, which redrew it. The layout puts the real image inside a drawn phone or screen.
      const screenUrl = screen_image_url || null;
      // Resolved before any spinner shows: no product is a question, not a failed ad.
      const product = await resolveAdProduct(context, { productImageUrls: product_image_urls, productIds: product_ids, productName: product_name, screen: Boolean(screenUrl) })
        .catch((err) => ({ ok: false, error: "Couldn't look up the product.", suggestion: err?.message || "Try again in a moment." }));
      if (!product.ok) return JSON.stringify(productNotResolved(product));
      // A pick drawn as offered is already written; a pick with a change is written again.
      const progress = chatAdProgress(context, n, { written: Boolean(picked?.length) && !mixed && !(change?.trim() || picture?.trim()) });
      try {
        // ⚠️ A PICK WITH A CHANGE IS THAT IDEA REWRITTEN (live test 2026-10-02): "the third one, but
        // early morning with coffee" went in as the owner's picture and replaced the idea's designed
        // chat card with a photo of a phone, whose screen the image model painted as clip art.
        const rewrite = picked?.length && (mixed || change?.trim() || picture?.trim()) ? changedPick(picked, change || picture, { combine: mixed }) : null;
        const made = rewrite
          ? await makeChatAds(context, { product, ownerSaid: rewrite, resultsSay: results_say || null, count: n, aspectRatio, progress, screenUrl })
          : await makeChatAds(context, { product, ideas: picked, ownerSaid: owner_said, picture: picture || null, resultsSay: results_say || null, count: n, aspectRatio, progress, screenUrl });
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
