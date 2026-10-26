/**
 * What Blot knows about the business (business_facts), grouped by kind. Pure.
 *
 * ⚠️ MATERIAL, NOT A MENU. These are handed to the ad step as true things to build from, and the
 * brief says so (renderClientBlock). A kit field shaped like ad copy was copied into ad after ad;
 * a pool of plain facts gives the model room, and ideas still start from the buyer.
 */
import { quoteWords } from "@/lib/ads/creative/quoteWords";

const KINDS = ["how_it_works", "proof", "alternative", "detail", "customer_words", "brand_words"];
const MAX_PER_KIND = 15;

/**
 * ⚠️ THE OLD KIT'S COPIES STAND DOWN ONCE THE SITE OR THE OWNER HAS SAID SOMETHING. They were
 * carried over at the migration so nothing was lost, but they are the old scan's benefit claims
 * ("Integrates seamlessly…"), the lines ads kept repeating. The kit still shows them to delete.
 */
export function buildFactsSection(rows) {
  const out = Object.fromEntries(KINDS.map((k) => [k, []]));
  const newer = (rows || []).some((r) => r?.source === "site" || r?.source === "owner");
  for (const r of (rows || []).filter((x) => !(newer && x?.source === "old_brand_kit"))) {
    const raw = typeof r?.text === "string" ? r.text.trim() : "";
    // A customer's words reach the ad step without their name (quoteWords).
    const text = r?.kind === "customer_words" ? quoteWords(raw) : raw;
    if (text && out[r.kind] && out[r.kind].length < MAX_PER_KIND) out[r.kind].push(text);
  }
  const count = KINDS.reduce((n, k) => n + out[k].length, 0);
  return { count, ...out };
}
