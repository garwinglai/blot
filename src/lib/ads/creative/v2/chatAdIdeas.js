/**
 * The ad ideas Blot offered in a chat that is not building a campaign, saved so a tap draws
 * exactly the idea that was shown (tool results do not reach the next turn).
 *
 * ⚠️ FREE CREATION, NOT A TEST PLAN (owner call 2026-10-02). Outside a campaign the owner wants
 * variety and Blot's creativity: a few different angles to pick from, or "you pick". Nothing here
 * reads what was tested before; a live campaign's new test is the path that does (adsAlreadyMade).
 */
import { mergeConversationKey } from "@/lib/ads/campaignFlow/mergeConversationKey";

export const CHAT_AD_IDEAS_KEY = "chat_ad_ideas";

/** The ideas on record, the product they were written for, and on a draft the ad they are for. */
export function readChatAdIdeas(conversation) {
  const rec = conversation?.metadata?.[CHAT_AD_IDEAS_KEY];
  return {
    productId: rec?.product_id || null, planId: rec?.plan_id || null,
    adIndex: Number.isInteger(rec?.ad_index) ? rec.ad_index : null,
    ideas: Array.isArray(rec?.ideas) ? rec.ideas : [],
  };
}

/** The ideas at these 1-based numbers, in order, skipping any that are not on record. Pure. */
export function pickIdeas(ideas, numbers = []) {
  return [...new Set(numbers)].map((n) => ideas[n - 1]).filter(Boolean);
}

export function saveChatAdIdeas(ctx, { productId = null, planId = null, adIndex = null, ideas }) {
  return mergeConversationKey({
    supabase: ctx.supabase, userId: ctx.userId, conversationId: ctx.conversationId, conversation: ctx.conversation,
    key: CHAT_AD_IDEAS_KEY, mutate: () => ({ product_id: productId, plan_id: planId, ad_index: adIndex, at: new Date().toISOString(), ideas }),
  });
}

/**
 * The message under Blot's line: each idea as the owner would judge it, and the ways to answer.
 * `adNumber`: the draft ad the ideas are for. Pure.
 */
export function renderAdIdeasDocument(ideas, { adNumber = null } = {}) {
  if (!ideas?.length) return "";
  const lines = ideas.map((idea, i) => {
    // ⚠️ ONE LINE PER IDEA (live test 2026-10-02): the chat's Markdown folds a list item's line
    // breaks into one run, so "No words on the image Clean phone chat" read as one sentence. The
    // writer's words can carry their own quote marks, which printed as ""Too small"".
    const words = String(idea.on_image_words || "").trim().replace(/^["“”']+|["“”']+$/g, "");
    const parts = [words ? `On the image: "${words}"` : "No words on the image", String(idea.format || "").trim()].filter(Boolean);
    const argument = String(idea.argument || "").trim();
    return `${i + 1}. **${argument.charAt(0).toUpperCase()}${argument.slice(1)}** · ${parts.join(" · ")}`;
  });
  // ⚠️ NO BUTTONS (owner calls 2026-10-02, plain chat then drafts): the owner talks the ideas over
  // with Blot and picks, mixes or redirects in their own words.
  const ask = adNumber ? `Tell me which to build for Ad ${adNumber}, what to change, or describe the ad you want.` : "Tell me which to make, what to mix or change, or describe the ad you want.";
  return [lines.join("\n\n"), ask].join("\n\n");
}
