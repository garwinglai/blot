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
/**
 * ⚠️ A PRODUCT'S OWN FACTS STAND APART (owner call 2026-11-04). The loader hands over the business's
 * facts and this product's (product_id set); mixed into one list, the writer for a $98 wool runner
 * read sock blends, washing steps and other shoes' prices, and nothing about why that shoe is
 * comfortable. `about_product` holds what is about this product; the kinds hold the business's.
 * Customer and brand words stay in their own lists, since they are quoted, not built from.
 */
const QUOTED = new Set(["customer_words", "brand_words"]);

export function buildFactsSection(rows) {
  const out = { about_product: [], ...Object.fromEntries(KINDS.map((k) => [k, []])) };
  const newer = (rows || []).some((r) => r?.source === "site" || r?.source === "owner");
  for (const r of (rows || []).filter((x) => !(newer && x?.source === "old_brand_kit"))) {
    const raw = typeof r?.text === "string" ? r.text.trim() : "";
    // A customer's words reach the ad step without their name (quoteWords).
    const text = r?.kind === "customer_words" ? quoteWords(raw) : raw;
    const list = r?.product_id && !QUOTED.has(r.kind) && out[r.kind] ? out.about_product : out[r?.kind];
    if (text && list && list.length < MAX_PER_KIND) list.push(text);
  }
  const count = ["about_product", ...KINDS].reduce((n, k) => n + out[k].length, 0);
  return { count, ...out };
}
