/**
 * Can a stranger say what is being sold, from the parts of the ad they actually read?
 *
 * ⚠️ THE PLATFORM WAS ONLY EVER IN THE BODY COPY. Live 2026-09-22, both ads in a set named
 * Meta exactly once each — in `primary_text`, the line a feed scroller passes. The two
 * surfaces that are always read said this:
 *
 *     picture:  "Which ad paid off?"          headline: "Which ads pay for themselves?"
 *     picture:  "Agency brain. No agency fees."  headline: "The next move, made for you"
 *
 * Read by somebody who already knows the product, those are fine. Read by the cold founder
 * they are aimed at, "ads" could be Google, TikTok, a spreadsheet or a course, and "agency"
 * could be recruiting, design or travel.
 *
 * ⚠️ `namesTheProduct` ALREADY EXISTED AND WAS TOO WEAK IN BOTH DIRECTIONS. It wanted the
 * business NAME, which a stranger cannot decode ("Blot" says nothing), and it accepted it in
 * primary_text, which is the weakest surface in the ad.
 *
 * ⚠️ AND THE WORD HAS TO BE A DISTINCTIVE ONE. The failing ads DID say "ads" and "agency" —
 * they are in the business's own description, so any plain overlap rule passes them. The
 * words that disambiguate are the ones only this business would use: the platform it runs
 * on, the material it is made of, the thing it hands you. The generic marketing vocabulary
 * is exactly what makes an ad ambiguous, so it does not count.
 *
 * Measured on every real set these dogfoods produced: both flagged Blot ads fail, a version
 * naming Meta passes, Allbirds passes on "Merino Wool Runner", Northgate on "40 images + 6
 * videos". Pure.
 */

/** Marketing vocabulary that names a category without narrowing it. */
const GENERIC = new Set([
  "ad", "ads", "advert", "adverts", "advertising", "marketing", "campaign", "campaigns",
  "agency", "agencies", "growth", "result", "results", "sale", "sales", "lead", "leads",
  "business", "businesses", "brand", "brands", "strategy", "strategies", "creative",
  "creatives", "performance", "spend", "budget", "budgets", "customer", "customers",
  "money", "team", "teams", "online", "digital", "platform", "software", "tool", "tools",
  "service", "services", "product", "products", "solution", "solutions", "account",
]);

const STOP = new Set([
  "the", "a", "an", "and", "or", "to", "of", "in", "on", "for", "with", "your", "you", "their",
  "it", "is", "are", "no", "not", "one", "that", "this", "at", "as", "be", "by", "from", "my",
  "our", "we", "they", "when", "what", "how", "all", "every", "each", "into", "out", "who",
  "which", "them", "its", "his", "her", "was", "were", "been", "has", "have", "had", "can",
  "will", "would", "should", "more", "most", "just", "only", "then", "than", "so", "but", "if",
]);

const wordsIn = (text) => String(text || "").toLowerCase()
  .replace(/[^a-z0-9$ ]+/g, " ")
  .split(/\s+/)
  .filter((w) => w.length > 2 && !STOP.has(w));

/**
 * The words that would tell a stranger what this business sells, taken from the business's
 * own record of itself. The brand NAME is deliberately not one of them: it is what the ad
 * is selling, never what the ad is about.
 */
export function distinctiveTerms(research) {
  const brand = research?.sections?.brand || {};
  const name = String(brand.business?.name || "").toLowerCase();
  const sources = [
    brand.business?.description,
    brand.business?.tagline,
    ...(brand.business?.value_props || []),
    research?.sections?.product?.title,
  ].filter(Boolean);

  const terms = new Set();
  for (const source of sources) {
    for (const word of wordsIn(source)) {
      if (GENERIC.has(word) || word === name || name.split(/\s+/).includes(word)) continue;
      terms.add(word);
    }
  }
  return terms;
}

/** Does this line carry one of them? */
export function carriesWhatItIs(text, terms) {
  if (!terms?.size) return true; // Nothing on record to judge against: do not invent a failure.
  return wordsIn(text).some((w) => terms.has(w));
}
