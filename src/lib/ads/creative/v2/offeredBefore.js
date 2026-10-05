/**
 * The angles Blot already put in front of this owner, for this product, in earlier chats.
 *
 * ⚠️ THE SAME PROMPT WROTE THE SAME MENU (dogfood 2026-10-05). Every campaign and every idea set on
 * garwing@blot.dev from 2026-10-02 on was the same four bets (chat with it, agencies turn you away,
 * one photo becomes 20 ads, a morning review), because the writer saw the same profile each time
 * and nothing it had already offered. It is told what the owner has seen, so a new menu is new
 * thinking, and an old bet comes back only when it is still the one it would bet on first.
 * Lines, not records. Reads only; a history that cannot be read is an empty one.
 */
import { currentAngleOptions } from "@/lib/ads/campaignFlow/angles/anglePickRecord";
import { saysTheSame, repeatsAnAd } from "./repeatsAnAd";

const CONVERSATIONS = 12;
const MAX_LINES = 12;
const DAYS = 45;

/** The arguments one conversation offered, for this product. Pure. */
export function offeredIn(metadata = {}, productId = null) {
  const m = metadata || {};
  const sameProduct = (id) => !productId || !id || id === productId;
  const menu = sameProduct(m.active_product_id) ? (currentAngleOptions(m.campaign_angle_pick)?.options || []).map((o) => o?.label) : [];
  const ideas = m.chat_ad_ideas && sameProduct(m.chat_ad_ideas.product_id) ? (m.chat_ad_ideas.ideas || []).map((i) => i?.argument) : [];
  return [...menu, ...ideas].map((s) => String(s || "").replace(/\s+/g, " ").trim()).filter(Boolean);
}

/** Newest first, one line per bet: a reworded repeat is the same bet. Pure. */
export function offeredLines(conversations = [], { productId = null } = {}) {
  const kept = [];
  for (const c of conversations) {
    for (const said of offeredIn(c?.metadata, productId)) {
      if (kept.length < MAX_LINES && !kept.some((k) => saysTheSame(k, said))) kept.push(said);
    }
  }
  return kept.map((s) => `- ${s}`);
}

/**
 * ⚠️ AT MOST ONE BET THE OWNER HAS SEEN, IN CODE (angle round 1, 2026-10-05): told what was seen
 * and to bring back one at most, the writer put up the same four labels word for word. Pure.
 */
export function seenAgain(ads = [], offered = []) {
  const seen = ads.flatMap((ad, i) => (repeatsAnAd([ad], offered).length ? [i] : []));
  return seen.slice(1).map((i) => `Ad ${i + 1} ("${ads[i].argument}") is a bet this owner has already seen from you, and so is ad ${seen[0] + 1}. Keep at most one seen bet and make this one new ground.`);
}

/** @returns {Promise<string[]>} never throws */
export async function offeredBefore(ctx, { productId = null } = {}) {
  if (!ctx?.supabase || !ctx?.userId) return [];
  const since = new Date(Date.now() - DAYS * 86400000).toISOString();
  try {
    // This chat counts too: a second set asked for here is new ground, not the first set again.
    const { data } = await ctx.supabase.from("conversations").select("id, metadata").eq("user_id", ctx.userId)
      .gte("updated_at", since).order("updated_at", { ascending: false }).limit(CONVERSATIONS);
    return offeredLines(data || [], { productId });
  } catch {
    return [];
  }
}
