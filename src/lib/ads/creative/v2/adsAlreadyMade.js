/**
 * What a live campaign has already tested, for the writer making its next ad.
 *
 * ⚠️ ONLY ON A LIVE CAMPAIGN (owner calls 2026-10-02). There a new ad is a test, and it has to be a
 * different bet from the campaign's whole history (the ledger, paused and deleted ads too), or a
 * refresh hands back a variation of the ad it replaces. Plain chat is free creation and reads
 * nothing here. Lines, not records: the writer needs the argument and the words, never ids.
 */
import { fetchCreativeLedger } from "@/services/analysis/creativeLedger";

const MAX_LINES = 20;

const clip = (s, n) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/** How a chat ad is named on its card. Pure. */
export function chatAdSummary(idea) {
  const words = String(idea?.on_image_words || "").trim();
  return [clip(idea?.argument, 80), words ? `On the image: "${clip(words, 80)}"` : null].filter(Boolean).join(". ");
}

/** The lines the writer reads. Pure. */
export function alreadyMadeLines(ledger = []) {
  const lines = ledger.map((c) => {
    const words = c.hook || c.headline;
    return `- ${clip(c.angle || "unnamed angle", 60)}${words ? `: "${clip(words, 90)}"` : ""}${c.pushed ? "" : " (never ran)"}`;
  });
  return [...new Set(lines)].slice(0, MAX_LINES);
}

/** @returns {Promise<string[]>} never throws; a history that cannot be read is an empty one */
export async function adsAlreadyMade(ctx) {
  if (!ctx?.activeCampaignId) return [];
  const ledger = await fetchCreativeLedger(ctx.supabase, ctx.userId, ctx.activeCampaignId).catch(() => []);
  return alreadyMadeLines(ledger);
}
