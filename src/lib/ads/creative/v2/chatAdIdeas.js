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
export const MAKE_ALL_TEXT = "Make all of them";
export const YOU_PICK_TEXT = "You pick, make one";

const say = (label, text) => `[${label}](/action/say?text=${encodeURIComponent(text)})`;
export const makeIdeaText = (n) => `Make idea ${n}`;

/** The ideas on record and the product they were written for. */
export function readChatAdIdeas(conversation) {
  const rec = conversation?.metadata?.[CHAT_AD_IDEAS_KEY];
  return { productId: rec?.product_id || null, ideas: Array.isArray(rec?.ideas) ? rec.ideas : [] };
}

/** The ideas at these 1-based numbers, in order, skipping any that are not on record. Pure. */
export function pickIdeas(ideas, numbers = []) {
  return [...new Set(numbers)].map((n) => ideas[n - 1]).filter(Boolean);
}

export function saveChatAdIdeas(ctx, { productId = null, ideas }) {
  return mergeConversationKey({
    supabase: ctx.supabase, userId: ctx.userId, conversationId: ctx.conversationId, conversation: ctx.conversation,
    key: CHAT_AD_IDEAS_KEY, mutate: () => ({ product_id: productId, at: new Date().toISOString(), ideas }),
  });
}

/** The message under Blot's line: each idea as the owner would judge it, and the ways to answer. Pure. */
export function renderAdIdeasDocument(ideas) {
  if (!ideas?.length) return "";
  const lines = ideas.map((idea, i) => {
    const words = String(idea.on_image_words || "").trim();
    return [
      `${i + 1}. **${String(idea.argument || "").trim()}**`,
      words ? `   On the image: "${words}"` : "   No words on the image",
      `   ${String(idea.format || "").trim()}`,
    ].join("\n");
  });
  const taps = [...ideas.map((_, i) => say(makeIdeaText(i + 1), makeIdeaText(i + 1))), say(MAKE_ALL_TEXT, MAKE_ALL_TEXT), say(YOU_PICK_TEXT, YOU_PICK_TEXT)];
  return [lines.join("\n\n"), taps.join(" "), "Or tell me what to change, or describe the ad you want."].join("\n\n");
}
