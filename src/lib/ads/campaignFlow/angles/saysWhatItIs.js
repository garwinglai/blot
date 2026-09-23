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
  // ⚠️ "AI" IS A CATEGORY WORD NOW, whatever it was five years ago. It is capitalised, so
  // it reads as a name and was the last thing letting "An agency in one AI chat" and the
  // bare logotype "Blot AI" through. Every competitor can claim it, which is the test
  // everything in this list has to fail.
  "ai", "artificial", "intelligence", "automated", "automation", "app", "saas",
]);

/**
 * A word only counts when it could tell a stranger WHAT IS BEING SOLD. Three kinds do:
 *
 *   a NAME     Meta, Facebook, Instagram, Merino — proper nouns, capitalised mid-sentence
 *   a NUMBER   40 images, 6 videos, 7 days — a quantity is a specific it cannot fake
 *   the PRODUCT'S OWN NAME — whatever the owner calls the thing they sell
 *
 * ⚠️ AND NOTHING ELSE, WHICH IS THE WHOLE FIX (measured 2026-09-23). Taking every
 * non-generic word out of the business description let three lines through that tell a
 * stranger nothing:
 *
 *   "Blot builds your campaigns for $59"    passed on "builds"
 *   "Campaigns running"                     passed on "running"   ← a mock dashboard label
 *   "Agency-level ads, made for founders"   passed on "founders"
 *
 * The first two passed on VERBS lifted out of "plans, builds and manages Meta ad
 * campaigns" — every business on earth builds, runs or manages something, so a verb
 * narrows nothing. The third passed on the BUYER, and who an ad is for is never what it
 * sells: a stranger who reads "made for founders" still cannot say what the thing is.
 *
 * "Campaigns running" is the one that matters. It is two words of interface furniture
 * drawn inside a fake product screenshot, and it satisfied the test that exists to prove
 * the picture can be understood on its own.
 */
const STOP = new Set([
  "the", "a", "an", "and", "or", "to", "of", "in", "on", "for", "with", "your", "you", "their",
  "it", "is", "are", "no", "not", "one", "that", "this", "at", "as", "be", "by", "from", "my",
  "our", "we", "they", "when", "what", "how", "all", "every", "each", "into", "out", "who",
  "which", "them", "its", "his", "her", "was", "were", "been", "has", "have", "had", "can",
  "will", "would", "should", "more", "most", "just", "only", "then", "than", "so", "but", "if",
]);

const clean = (token) => token.toLowerCase().replace(/[^a-z0-9]/g, "");
const usable = (word, name) => Boolean(word)
  && !GENERIC.has(word) && !STOP.has(word) && !name.has(word);

/** Every word of a line, for matching against the terms. */
const wordsIn = (text) => String(text || "").toLowerCase()
  .replace(/[^a-z0-9$ ]+/g, " ")
  .split(/\s+/)
  .filter(Boolean);

/**
 * Names and numbers out of a sentence.
 *
 * ⚠️ NOT THE FIRST WORD OF A SENTENCE, which is capitalised for grammar rather than
 * because it is a name. Nothing is lost when it IS a name: the business's own name is
 * excluded anyway, and a product's name is read from the product title instead.
 */
function namesAndNumbers(text, name) {
  const found = new Set();
  for (const sentence of String(text || "").split(/(?<=[.!?])\s+/)) {
    const tokens = sentence.match(/[A-Za-z0-9][A-Za-z0-9'&-]*/g) || [];
    tokens.forEach((token, i) => {
      const word = clean(token);
      if (!usable(word, name)) return;
      const isNumber = /\d/.test(token);
      const isName = i > 0 && /^[A-Z]/.test(token);
      if ((isNumber || isName) && word.length >= 2) found.add(word);
    });
  }
  return found;
}

/**
 * The words that would tell a stranger what this business sells, taken from the business's
 * own record of itself. The brand NAME is deliberately not one of them: it is what the ad
 * is selling, never what the ad is about.
 */
export function distinctiveTerms(research) {
  const brand = research?.sections?.brand || {};
  const name = new Set(String(brand.business?.name || "").toLowerCase().split(/\s+/).filter(Boolean));
  const prose = [brand.business?.description, brand.business?.tagline, ...(brand.business?.value_props || [])].filter(Boolean);

  const terms = new Set();
  for (const source of prose) for (const word of namesAndNumbers(source, name)) terms.add(word);

  // ⚠️ THE PRODUCT TITLE COUNTS WHOLE. It is the one field that exists to say what the
  // thing is, so its words need no capital to earn their place — "merino wool runner" is
  // what a stranger is being sold even when the description never capitalises it.
  for (const word of wordsIn(research?.sections?.product?.title)) {
    if (usable(word, name) && word.length > 2) terms.add(word);
  }
  return terms;
}

/** Does this line carry one of them? */
export function carriesWhatItIs(text, terms) {
  if (!terms?.size) return true; // Nothing on record to judge against: do not invent a failure.
  return wordsIn(text).some((w) => terms.has(w));
}
