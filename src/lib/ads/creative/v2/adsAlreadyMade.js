/**
 * The ads already made for this business that a new one must be a different bet from.
 *
 * ⚠️ ONE LIST, WHEREVER THE OWNER IS (owner call 2026-10-02). Creating, adding, regenerating and
 * testing on a live campaign are one experience, so the writer sees what is already on the table
 * instead of starting from nothing: a live campaign's whole test history (the ledger, paused and
 * deleted ads too), and the ads already drawn in this chat. Lines, not records: the writer needs
 * the argument and the words, never ids or numbers to copy.
 */
import { fetchCreativeLedger } from "@/services/analysis/creativeLedger";

const MAX_LINES = 20;
export const V2_MARK = "[creative v2";

const clip = (s, n) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/** How a chat ad is named on its card, and read back here. Pure. */
export function chatAdSummary(idea) {
  const words = String(idea?.on_image_words || "").trim();
  return [clip(idea?.argument, 80), words ? `On the image: "${clip(words, 80)}"` : null].filter(Boolean).join(". ");
}

/** The lines the writer reads. Pure. */
export function alreadyMadeLines({ ledger = [], chatAds = [] } = {}) {
  const fromLedger = ledger.map((c) => {
    const words = c.hook || c.headline;
    const said = words ? `"${clip(words, 90)}"` : "";
    return `- ${clip(c.angle || "unnamed angle", 60)}${said ? `: ${said}` : ""}${c.pushed ? "" : " (never ran)"}`;
  });
  const fromChat = chatAds.map((s) => `- ${s} (made in this chat)`);
  return [...new Set([...fromLedger, ...fromChat])].slice(0, MAX_LINES);
}

/** The v2 ads drawn earlier in this conversation, newest first, as their card summaries. */
async function chatAdsIn(supabase, conversationId) {
  if (!supabase || !conversationId) return [];
  const { data } = await supabase.from("chat_messages").select("metadata")
    .eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(30);
  return (data || []).flatMap((m) => (m.metadata?.generated_images || [])
    .filter((g) => String(g?.generation_prompt || "").startsWith(V2_MARK) && g.prompt)
    .map((g) => g.prompt));
}

/** @returns {Promise<string[]>} never throws; a list that cannot be read is an empty one */
export async function adsAlreadyMade(ctx) {
  const [ledger, chatAds] = await Promise.all([
    ctx?.activeCampaignId ? fetchCreativeLedger(ctx.supabase, ctx.userId, ctx.activeCampaignId).catch(() => []) : [],
    chatAdsIn(ctx?.supabase, ctx?.conversationId).catch(() => []),
  ]);
  return alreadyMadeLines({ ledger, chatAds });
}
