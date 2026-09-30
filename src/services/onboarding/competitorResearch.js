/**
 * Who else is advertising on what this business sells, before they have an account.
 *
 * ⚠️ ONE AD-LIBRARY SEARCH, THEN A MODEL PICKS FROM WHAT CAME BACK. The obvious
 * design is to ask a model to name three competitors and then look each one up.
 * It is worse, for one reason: a model asked to name rivals will happily produce
 * a plausible brand that runs no Meta ads at all, and the visitor gets a named
 * section with nothing in it. Searching FIRST means every brand on screen is a
 * brand with real ads, and the model's only job is choosing between advertisers
 * that already exist — which it cannot hallucinate its way out of.
 *
 * ⚠️ IT IS NOT META'S OFFICIAL API AND IT CANNOT BE. `ads_archive` only returns
 * ads that reached the EU or are political, so US commercial ads are
 * structurally excluded — see services/scrapeCreators/adLibrary.js. This is the
 * public Ad Library website via ScrapeCreators, the same source the signed-in
 * Research panel uses, so the two agree.
 *
 * ⚠️ EVERY FAILURE RETURNS NULL AND NONE OF THEM THROW. This runs beside the
 * brand read and the page audit on a public endpoint. A competitor search that
 * 500s must cost a tab, never the analysis the visitor actually came for.
 *
 * ⚠️ FINDING NOBODY IS NOT ONE OF THOSE FAILURES. A search that ran cleanly and
 * turned up no advertisers comes back as a result with an empty `brands` and the
 * terms it tried, so the tab can say what was searched. Null means the search
 * could not be run — no usable keyword, or something threw.
 *
 * ⚠️ UNMETERED, DELIBERATELY. There is no account to bill. What bounds it is the
 * per-IP limit on lead creation (3/hour, 10/day) and the ONBOARDING_ANALYSES
 * daily cap, the same two that bound the brand read. Listed in
 * lib/billing/__tests__/meterCoverage.test.js under UNMETERED_BY_DESIGN.
 */

import { z } from "zod";
import { fetchAdvertiserAds, searchAdLibrary } from "@/services/scrapeCreators/adLibrary";
import { rankCompetitorAds } from "@/lib/ads/research/rankCompetitorAds";
import {
  brandDomain, dedupeAdvertisers, groupByAdvertiser, longestRunning, onTopicCount,
  looksLikeFunnel, mediaMix, relevantFirst, runningDays, termReach,
} from "@/lib/ads/research/groupByAdvertiser";
import { DISCARD_REASONS, discardLedger } from "@/lib/ads/research/discardLedger";
import { brandDisplayName } from "@/lib/ads/research/brandName";
import {
  BUILDING_DAYS, PROVEN_DAYS, adStats, marketStats,
} from "@/lib/ads/research/competitorStats";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { tagAdAngles } from "@/services/research/tagAdAngles";

const BRANDS = 3;
/**
 * Below this, say nothing rather than pad.
 *
 * ⚠️ A THIN POOL USED TO SHIP THREE CONFIDENT SECTIONS ANYWAY, AND THAT IS THE
 * WORST THING THIS FEATURE CAN DO. A live Lolliday run searched six terms across
 * all three rounds, ended with ONE advertiser clearing the bar, and still
 * rendered three — the other two being an anti-aging skincare advertorial and an
 * artery supplement. "No competitor ads found" is already a supported state in
 * the checklist and in LeadCompetitors, and on a stranger's audition it is worth
 * more than three sections that are visibly wrong.
 */
/**
 * ⚠️ ONE, NOT TWO, AND THE TWO WAS PADDING THE PAGE. A floor of two meant a
 * category with a single genuine advertiser reported nothing at all, while a
 * category with one genuine advertiser and one marketplace reported both — so
 * the system was structurally rewarded for keeping the marketplace. "One rival
 * in your trade buys Meta ads" is a finding an owner can act on: attention is
 * cheap and demand is unproven. Nothing is a finding they cannot.
 */
const MIN_BRANDS = 1;
const ADS_PER_BRAND = 5;
const SEARCH_LIMIT = 50;
const MAX_ROUNDS = 3;

/**
 * Two searches whose words match in any order are one search.
 *
 * ⚠️ AND A PLURAL IS THE SAME WORD. A live run searched "Atlanta bounce house
 * rentals" and "Atlanta bounce house rental" in the same three rounds and paid
 * for both, because sorted-word comparison treats "rentals" and "rental" as
 * different. Stemming is crude on purpose: it only has to be CONSISTENT, so
 * "business" collapsing to "busines" costs nothing as long as both spellings do.
 */
const stem = (w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);
export const termKey = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ")
  .split(/\s+/).filter(Boolean).map(stem)
  .sort()
  .join(" ");

/**
 * How many usable candidates end the search.
 *
 * ⚠️ MORE THAN WE SHOW, BECAUSE THE GATES RUN AFTERWARDS. Stopping at three
 * meant stopping with exactly enough, and then the on-topic, vision and read
 * checks cut into a set with no slack — a live NomoHaus run finished with two
 * competitors and then one. The search cannot see what the gates will reject, so
 * the only thing it can do is leave them room.
 *
 * Five rather than ten: the point is headroom, not exhaustiveness, and every
 * extra round is another set of paid requests for a stranger with no account.
 */
const ENOUGH_CANDIDATES = BRANDS + 2;

/**
 * Its own domain separates a business from a funnel. A quiz host on
 * quiz.try-turmskin.com is not a competitor, and a link-in-bio is not a brand.
 */
const hasOwnDomain = (b) => (b.ads || []).some((a) => brandDomain(a));

/**
 * The bar for counting toward "enough" while the search is still running.
 * More than one live ad separates a competitor from an experiment.
 */
const worthShowing = (b) => (b.ad_count || 0) >= 2 && hasOwnDomain(b);

/**
 * Who the model gets to choose between.
 *
 * ⚠️ THE TWO-AD FLOOR IS A PREFERENCE, NOT AN ENTRY REQUIREMENT, AND TREATING IT
 * AS ONE REJECTED WHOLE CATEGORIES. Measured live on an Atlanta florist:
 * "0 of 10 advertisers cleared the bar after 4 searches". Ten real advertisers
 * with real domains were thrown away before the pick ever saw them, and the
 * owner was told Blot could not find enough competitors.
 *
 * ⚠️ AND `ad_count` HERE IS THE KEYWORD POOL, NOT THE LIBRARY. The rival's own
 * page is not read until after the pick, so this number counts how many of their
 * ads happened to contain our words — one, for almost every local vendor on a
 * city-scoped term. groupByAdvertiser learned this and dropped its own floor to
 * one for exactly this reason; the lesson simply never crossed the file
 * boundary. A florist who surfaces once on "Atlanta florist" may run twenty ads.
 *
 * So the floor applies when the pool can satisfy it and steps aside when it
 * cannot. Same rule the gates below already follow: thin the set, never gut it.
 */
/**
 * ⚠️ AND THE DOMAIN REQUIREMENT WENT THE SAME WAY, FOR THE SAME REASON. Tiering
 * on it only moved the bug: measured live, "shortlist 1 of 10" handed the model
 * a single candidate and called it a choice. Nine were local florists that boost
 * posts or link to their Facebook page, which is how a business without a
 * website advertises — see looksLikeFunnel.
 *
 * Nothing is filtered here now except advertisers that are visibly funnels. The
 * strong ones sort first so a truncated list keeps the best evidence, and the
 * pick decides, which is what this file has always said should happen: quality
 * is the model's job, and it has three peer tests to do it with.
 */
function shortlistFrom(candidates, ledger = null) {
  const kept = [];
  for (const b of candidates || []) {
    if (looksLikeFunnel(b.ads)) { ledger?.drop(b, DISCARD_REASONS.FUNNEL); continue; }
    kept.push(b);
  }
  return kept.sort((a, b) => Number(worthShowing(b)) - Number(worthShowing(a)));
}

/**
 * ⚠️ THE SEARCH TERM DECIDES EVERYTHING DOWNSTREAM, AND A HEURISTIC GOT IT
 * WRONG IN THE MOST EXPENSIVE WAY. The first version took the brand read's
 * tagline and truncated it to six words. For a pet-goods brand that produced
 * "Playful pet goods for the design", and a live run measured what that returns:
 *
 *   "Playful pet goods for the design"  26 ads, 16 advertisers, 0 VIDEO
 *      → Huion (drawing tablets), Wesgroup Properties (real estate)
 *   "pet cooling mat"                   30 ads, 12 advertisers, 16 video
 *      → Rhykin Pet Co, The Dog Hub Co
 *   "washable pee pads"                 30 ads, 16 advertisers, 18 video
 *      → Furry Basics, PuppyPad, Pupiboo
 *
 * A tagline is marketing prose. The Ad Library matches it word by word, so
 * "design" and "goods" pulled in a graphics-tablet company and a property
 * developer, and the reported "no videos" was not our filtering at all — that
 * search genuinely contains none.
 *
 * ⚠️ SO THE TERMS ARE CHOSEN BY A MODEL, WHICH IS WORTH A CALL. It is the single
 * highest-leverage decision in the feature: every competitor, every ad and every
 * line of the snapshot is downstream of it. The brand read already names the
 * products ("cooling mats, washable pads, elevated beds"); turning those into
 * what a BUYER would type is judgment, and a truncation cannot do it.
 */
const TERMS_SCHEMA = z.object({
  terms: z
    .array(z.string())
    .describe("2 to 3 short product search phrases a buyer would type, most central first"),
});

/**
 * ⚠️ A RETRY THAT IS ONLY TOLD "NOT ENOUGH" REPHRASES ITSELF. The two ways a
 * term fails need opposite corrections, and the model cannot tell them apart
 * from a count: a term that was too narrow returned almost nothing and wants a
 * broader trade word, while a term built from occasion words returned plenty of
 * the wrong thing and wants a narrower one. Live, the retry was given only the
 * count and produced three word-order permutations of the term that had already
 * failed.
 */
/**
 * Words present in EVERY phrase that was tried.
 *
 * ⚠️ THIS IS HOW A CITY GETS CAUGHT WITHOUT KNOWING IT IS A CITY. The engine
 * never receives the location as a field — it only ever appears inside a brand
 * description — so the only reliable signal that a whole round was scoped to one
 * place is that every term carried the same word. Whatever that word is, it is
 * the constant across three searches that between them found nobody, and it is
 * the first thing worth changing.
 */
/**
 * ⚠️ STOP WORDS ARE EXCLUDED, OR THE ADVICE READS AS NONSENSE. "and" is three
 * letters and clears a bare length check, so two terms joined by it would have
 * the retry told to drop the word "and" from every phrase. Kept to the handful
 * that actually turn up in a two-to-four-word trade phrase — anything longer
 * would start eating real trade words like "spa", "gym" or "dog".
 */
const TERM_STOP_WORDS = new Set(["and", "for", "the", "with", "your", "our"]);

export function sharedWords(tried) {
  const sets = (tried || []).map((t) => new Set(
    termKey(t).split(" ").filter((w) => w.length > 2 && !TERM_STOP_WORDS.has(w)),
  ));
  if (sets.length < 2) return [];
  return [...sets[0]].filter((w) => sets.every((s) => s.has(w)));
}

function diagnose(tried) {
  const shared = sharedWords(tried);
  /**
   * ⚠️ THE CITY IS THE FIRST THING TO DROP, AND RULE 8 IS WHY IT WAS THERE.
   * "Put the city in every term" is right for a trade that advertises locally at
   * scale and catastrophic for one that does not — the Ad Library matches
   * literally, so a city word nobody writes on an ad removes every result.
   * Measured live on the Atlanta florist trade:
   *     "Atlanta floral installations" →  1 ad,  1 advertiser
   *     "Atlanta floral arrangements"  → 10 ads, 1 clearing the 2-ad bar
   *     "florist"                      → 30 ads, 17 advertisers
   *     "flower delivery"              → 29 ads, 20 advertisers
   * The same city is fine for the trade next door: "Atlanta party rentals"
   * returns 30 ads across 9 real local vendors. So local goes first and the
   * retry is where it comes off, rather than never trying local at all.
   */
  const dropShared = shared.length
    ? ` Every phrase you tried contains "${shared.join('" and "')}".`
      + ` If that is the CITY, KEEP IT. Widen by naming a DIFFERENT product or service this business sells, not by deleting the place.`
      + ` Dropping the city is what finds advertisers who are not competitors: measured on an Atlanta florist, the bare terms "florist" and "flower delivery" returned Rockcastle Florist, a shop with three locations in Rochester New York whose every ad names the Finger Lakes. Real, durable, and 900 miles from this customer.`
      + ` If the shared word is NOT a place, drop it.`
      + ` Do not repeat any phrase above: word order and plurals are ignored, so a reordering or a singular is the same search and buys nothing.`
    : "";

  return `The likeliest reason: those phrases are not what a vendor in this trade writes on an ad.`
    + ` Either they were too narrow to appear in anyone's copy (like "custom balloon arch Atlanta", which returned 1 ad),`
    + ` or they were built from everyday occasion words that long-form advertorials also contain (like "Atlanta kids party package", which returned 24 ads that were almost all supplement funnels).`
    + dropShared
    + ` Name the TRADE this time, the way a business in it would describe itself in a directory.`;
}

/**
 * The product block, when a run is scoped to one.
 *
 * ⚠️ THE TITLE ALONE IS OFTEN TWO WORDS, which is why the type and description
 * come too. An owner typing "flower service" into the product field has told us
 * the trade and nothing else; the description is where "installations for
 * weddings and events" lives, and that is what separates a florist from a flower
 * delivery service.
 */
export function productBlock(product) {
  if (!product?.title) return null;
  const lines = [`  ${product.title}${product.product_type ? ` (${product.product_type})` : ""}`];
  const about = String(product.description || "").replace(/\s+/g, " ").trim().slice(0, 400);
  if (about) lines.push(`  ${about}`);
  return lines.join("\n");
}

async function pickSearchTerms(brand, { tried = [], found = 0, unmetered = true, product = null } = {}) {
  const a = brand?.analysis || {};
  const scope = productBlock(product);
  /**
   * ⚠️ A SECOND ROUND IS TOLD WHAT FAILED, otherwise it produces near-synonyms
   * of the terms that just came back thin — "pet cooling mat" becomes "dog
   * cooling mat" and finds the same nobody. What is wanted on a retry is a
   * different ANGLE on the same business, not a rephrasing.
   */
  const retry = tried.length
    ? `\n\nAlready searched, and it found only ${found} usable advertisers: ${tried.map((t) => `"${t}"`).join(", ")}.

${diagnose(tried)}

Give a DIFFERENT ANGLE, not a rewording. Word order is ignored by this API, so "party backdrop rental Atlanta" is the same search as "Atlanta party backdrop rental" and buys nothing. Change the WORDS: name another service they sell, or the trade name for what they do.`
    : "";
  const { object } = await generateObjectWithFallback("fast", {
    schema: TERMS_SCHEMA,
    ...(unmetered ? { unmetered: true } : {}),
    prompt: `${scope ? `Find the other brands advertising THIS:

${scope}

The business selling it, for CONTEXT ONLY — where they operate and how their trade talks:` : "A business describes itself like this:"}

Name: ${a.business_name || "unknown"}
Category: ${a.industry || "unknown"}
${scope ? "Everything they do" : "What they sell"}: ${a.business_description || a.value_props?.[0] || "unknown"}

Give 2 or 3 short phrases to search Meta's Ad Library with, to find the OTHER brands advertising the same kind of product.

Rules that matter, each one learned from a search that failed:
${scope ? `
0. THE PRODUCT AT THE TOP IS THE SCOPE. THE BUSINESS DESCRIPTION IS NOT. Take the CITY and the trade VOCABULARY from the business; take the TRADE ITSELF from the product. A company that does flowers AND balloon installations, scoped to its flower service, competes with florists — not with balloon companies. Measured live on exactly that business: naming "flower service" returned "Atlanta balloon installation", "Atlanta backdrop rental" and "Atlanta event styling" — three searches for the products nobody asked about, and word for word what naming NO product returned. If your terms would be the same with the product removed, they are wrong.
` : ""}
1. Search the PRODUCT, never the slogan. "pet cooling mat" finds competitors. "Playful pet goods for the design-obsessed" found a graphics tablet company and a property developer, because it matched on the words "design" and "goods".

2. Be SPECIFIC, not categorical. This is the difference between a useful answer and a useless one, measured on real searches:
     "pet cooling mat"   → real pet brands
     "modern pet furniture" → a rug retailer and an auto parts factory
     "tiffin service"    → real Indian meal services
     "streaming service" → Starlink and a cholesterol affiliate network
   Broad category phrases get farmed by affiliates and dropshippers. Name the specific thing somebody buys.

3. Two to four words each. The Ad Library matches keyword by keyword, so a sentence matches nothing.

4. Use the words a VENDOR PUTS ON THEIR OWN ADS, not the words a shopper would type into Google. This is the most important rule here and it is the opposite of search-engine instinct, because the Ad Library is not a search engine: it matches your words literally against ad COPY. The only phrases that retrieve anything are phrases your competitors have already written down themselves. Measured on an Atlanta kids-party company:
     "Atlanta party rentals"  → Jumptastic, Bounce House Atlanta, Jump and Slide Atlanta
     "Atlanta birthday party" → a blood-pressure advertorial and an artery-supplement funnel
   Both describe the same business. The first is how the vendor sells. The second is the occasion the customer is shopping for, and no vendor writes it on an ad.

5. NEVER name the occasion, the customer or the feeling. "birthday", "kids", "party ideas", "package", "celebration", "special day", "big day" are words that turn up in ordinary storytelling, and that is exactly what makes them poison here: the Ad Library matches ALL your words anywhere in the copy with no penalty for length, so a 20,000-character supplement advertorial contains nearly every common English word and matches nearly any query built from them. Measured: "Atlanta birthday party" returned 29 ads whose MEDIAN body was 19,735 characters, twenty of them advertorials; "Atlanta party rentals" returned a median of 438 characters and the real vendors. Trade words are rare inside a personal narrative. Occasion words are not.
   Name the trade: "party rentals", "balloon installation", "florist", "event decorator", "caterer", "photo booth rental".

6. If they sell several distinct things, give a term for each rather than one term that covers none of them well.

7. Prefer a term that would be useless for any OTHER industry. If the phrase could plausibly appear in an ad for something unrelated, it is too broad.

8. If the description names a CITY or region, PUT IT IN EVERY TERM. Not most, every. The city is what separates a Denver pilates studio from NordicTrack ("Denver reformer pilates" returns local studios, "reformer pilates classes" returns equipment brands), and a local business competes only with businesses its customers can actually buy from.

   ⚠️ A BARE TERM IS NOT A SAFE HEDGE, AND THAT IS THE CORRECTION. It used to be advice here to leave one phrase without the city, on the grounds that a bare term finds more advertisers. It does, and they are the wrong ones. Measured on an Atlanta florist: the bare terms "florist" and "flower delivery" returned Rockcastle Florist, a real shop with three locations in Rochester New York, every ad naming the Finger Lakes Region. It cleared every gate because it IS a florist. It is 900 miles from this customer. Finding fewer real rivals beats finding more advertisers in someone else's market.

   If the city genuinely returns nobody, the widening move is another PRODUCT this business sells, still with the city attached. Reporting one local rival is a finding. Reporting a florist in another state is a mistake the owner will catch immediately.`,
  });
  return (object?.terms || []).map((t) => String(t).trim()).filter(Boolean).slice(0, 3);
}

/**
 * The fallback when the model call fails: the description's own words, not the
 * tagline. Worse than a chosen term and much better than a slogan — the
 * description at least names products.
 */
export function searchKeyword(brand) {
  const a = brand?.analysis || {};
  const source = a.business_description || a.value_props?.[0] || "";
  const words = String(source)
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 5)
    .join(" ")
    .trim();
  return words || a.industry || null;
}

/**
 * ⚠️ `.nullable()` AND NEVER `.optional()`. Anthropic refuses a schema with more
 * than about two dozen optional parameters, and the failure is a 400 on the
 * whole call rather than a degraded answer. Nullable costs nothing and does not
 * count against that ceiling.
 */
/**
 * ⚠️ TWO CALLS, NOT ONE, AND THE SPLIT IS FORCED BY THE DATA. Picking happens on
 * what a keyword search returned; reading has to happen on what is actually
 * displayed, and those are different ads — the displayed ones come from each
 * winner's own library, which cannot be fetched until the winners are known.
 * One call would have written a snapshot about ads the reader cannot see, under
 * a heading that says "what the ads above say".
 *
 * Both are fast-tier and small. The cost of the second is worth not lying in a
 * heading.
 */
const PICK_SCHEMA = z.object({
  chosen: z
    .array(z.string())
    .describe("page_name values, copied EXACTLY from the candidate list, best competitor first"),
});

const READ_SCHEMA = z.object({
  /**
   * ⚠️ THE SEMANTIC GATE, AND IT IS ASKED HERE BECAUSE THIS IS THE FIRST MOMENT
   * ANYTHING HAS SEEN WHAT A BRAND ACTUALLY ADVERTISES. The pick ran on a
   * keyword sample; by now each brand's own library has been read, so a page
   * that qualified on one stray ad can finally be recognised as selling
   * something else. No structural rule catches that — a deshedding comb
   * advertiser has a real domain, plenty of live ads and a plausible name.
   */
  reject: z
    .array(z.string())
    .describe("page_name of any brand above that is NOT a real competitor. Empty when all belong."),
  /**
   * ⚠️ VISIBLE, AND IT IS NOW A CAPTION ON A CHART RATHER THAN A CARD OF ITS
   * OWN. The old shape asked the model for its own metric and label beside its
   * read, which meant the number on screen was a model's transcription of a
   * number we had already computed — a second source of truth, and the one more
   * likely to be wrong. The charts own the arithmetic now. This owns the
   * sentence a strategist would say over the top of it.
   *
   * Still visible, for the same reason the snapshot was: a stranger deciding
   * whether this thing can think has to see it think at least once, and every
   * sentence here is checkable against the chart directly above it.
   */
  read: z
    .string()
    .describe(
      "One or two sentences: what a media buyer should take from this competitive set. "
      + "No invented spend, impressions or click-through. "
      // ⚠️ THIS IS UI COPY, AND THE HOUSE RULE IS NO EM DASHES OR SEMICOLONS —
      // a model writing product prose reaches for both constantly. Seen live:
      // "the wrong category—swap in genuine footwear advertisers". Asking for
      // plain sentences here is cheaper than post-processing punctuation.
      + "Write plain sentences. No em dashes and no semicolons.",
    ),
  /**
   * ⚠️ WALLED. The difference between this and `snapshot` is observation versus
   * instruction: the snapshot says what competitors are doing, this says what
   * THIS business should do about it. leadStore.toPublicCompetitors strips it.
   */
  winners: z
    .array(
      z.object({
        pattern: z.string().describe(
          "What repeats across the longest-running ads. One plain sentence, "
          + "no em dashes and no semicolons.",
        ),
        why: z.string().describe(
          "Why it keeps working, in plain language. No em dashes and no semicolons.",
        ),
        applies_to: z.string().nullable().describe("What this business should do about it."),
      }),
    )
    .describe("2 to 4 patterns visible in the ads that have run longest"),
});

/**
 * The computed numbers, handed over so the sentence is written about the same
 * arithmetic the chart draws. Skipped entirely for a brand with no stats, which
 * is every brand stored before this shipped.
 */
/**
 * ⚠️ THE ON-TOPIC COUNT IS A FACT ON THIS LINE, NOT A GATE UPSTREAM. It used to
 * be a boolean veto that ran before this model saw anything and deleted the best
 * rival in the set for writing conversational copy. Stated here it is what it
 * always was — evidence that an advertiser may have entered on one stray ad —
 * and the model holding their actual copy is the thing qualified to weigh it.
 */
function statLine(b, terms = []) {
  const st = b.stats;
  if (!st) return "";
  const d = st.durability || {};
  const topic = onTopicCount(b.ads, terms);
  return `\n     ${st.live} live ads · ${d.proven || 0} past ${PROVEN_DAYS} days, ${d.building || 0} past ${BUILDING_DAYS}, ${d.testing || 0} newer`
    + ` · longest ${st.longest_days ?? "unknown"} days`
    + ` · ${st.formats.video} video / ${st.formats.image} image / ${st.formats.carousel} carousel`
    + (st.variations ? ` · ${st.variations} creative variations` : "")
    + (terms.length ? `\n     ${topic.hits} of ${topic.total} shown ads mention a phrase that was searched` : "");
}

/**
 * ⚠️ THE DOMAIN IS IN HERE BECAUSE ITS ABSENCE COST US TWO OF THREE RIVALS. A
 * live run for Blot kept Zapier and Helium 10 — general workflow automation and
 * Amazon seller software — alongside one genuine competitor. The pick was never
 * shown `zapier.com` or `pages.helium10.com`, and a media buyer given either
 * rejects it in a second. Every gate downstream inherited the mistake: the
 * report's headline advice was written about Zapier, and Zapier was the only
 * source of proven ads in the whole set.
 *
 * ⚠️ AND IT IS OMITTED, NEVER NEGATED, WHEN THERE ISN'T ONE. brandDomain returns
 * null for facebook.com and link-in-bios, which is how a local business without
 * a website advertises — nine of ten Atlanta florists. Printing "no website"
 * would invite the model to reject exactly the businesses Phase 1 fought to let
 * back in. Silence says nothing; a negative says something false.
 */
export function describeCandidate(b) {
  const mix = mediaMix(b.ads);
  const runs = b.ads.map((a) => runningDays(a)).filter((d) => d != null).sort((x, y) => y - x);
  const domain = b.link_domain || b.ads.map(brandDomain).find(Boolean) || null;
  const sample = b.ads
    .slice(0, 4)
    .map((a) => (a.ad_creative_bodies?.[0] || a.ad_creative_link_titles?.[0] || "").slice(0, 140))
    .filter(Boolean)
    .join(" | ");
  return `${b.page_name}${domain ? ` (${domain})` : ""} — ${b.ad_count} active ads `
    + `(${mix.video} video, ${mix.image} image, ${mix.carousel} carousel)`
    + `${runs.length ? `, longest running ${runs[0]} days` : ""}`
    + ` — ${sample || "no ad copy"}`;
}

/**
 * Who is asking, in enough detail to judge a rival by.
 *
 * ⚠️ THE PICK USED TO GET A NAME AND ONE CATEGORY WORD. "A business called
 * 'Blot' sells in the marketing category" — and then it was asked whether a
 * candidate serves the SAME BUYER making the SAME PURCHASE. Those tests are
 * unanswerable from a name, so the model fell back to matching the search
 * words, which is the very thing the tests exist to overrule. pickSearchTerms
 * has described the business properly since it was written; the judgment steps
 * simply never got the same paragraph.
 */
export function selfBlock({ brand, businessName, product }) {
  const a = brand?.analysis || {};
  const clean = (v, max = 400) => String(v || "").replace(/\s+/g, " ").trim().slice(0, max);

  const lines = [`Name: ${businessName || a.business_name || "this business"}`];
  if (a.industry) lines.push(`Category: ${clean(a.industry, 120)}`);

  const about = clean(a.business_description || a.value_props?.[0]);
  if (about) lines.push(`What they sell: ${about}`);

  const who = clean(a.target_audience, 200);
  if (who) lines.push(`Who buys it: ${who}`);

  // The one product this run was scoped to, when it was scoped to one.
  const scope = productBlock(product);
  if (scope) lines.push(`The product being advertised:\n${scope}`);

  return lines.join("\n");
}

/** Which of these advertisers are actually competitors. */
/**
 * ⚠️ IT PICKS THE WHOLE SET NOW, NOT THREE OF IT. The panel shows five and the
 * model was only ever asked for three, so two slots were always filled by a
 * backfill the model never saw — which is how an advertiser it had just declined
 * got onto the page anyway. Asking for as many as the surface shows is what
 * makes the pick binding.
 */
async function pickCompetitors({ candidates, self, business, want = BRANDS, unmetered = true }) {
  const { object } = await generateObjectWithFallback("fast", {
    schema: PICK_SCHEMA,
    ...(unmetered ? { unmetered: true } : {}),
    prompt: `The business looking for its competitors:

${self}

These advertisers all run Meta ads on the same search terms:

${candidates.map((b, i) => `${i + 1}. ${describeCandidate(b)}`).join("\n")}

Pick up to ${want} that a competent media buyer would call this business's real competitors.

A competitor passes THREE tests, and failing any one of them is a rejection:

  SAME BUYER. The same person, shopping for the same reason. A wholesale marketplace selling to resellers is not a competitor to a shop selling to consumers, however many ads it runs.

  SAME PURCHASE. Roughly the same kind of transaction and the same order of magnitude of money. A £40 bouquet and a pallet of stems are different businesses.

  SAME MARKET. Somewhere this business's customers can actually buy from. A real, durable, well-run advertiser in another country or another region is not a rival, it is a stranger. Measured: an Atlanta florist search returned a Rochester New York florist whose every ad names the Finger Lakes Region. It is a genuine florist and it is the wrong answer.

Skip marketplaces, retailers carrying many brands, affiliates, drop-shippers and content pages, even when they run the most ads.

⚠️ MATCHING THE SEARCH WORDS IS NOT PASSING A TEST, AND THE DOMAIN IS USUALLY THE TELL. Every advertiser here matched the same keywords, so the keywords cannot separate them — that is what the three tests are for. Measured: a search for Meta ads automation software returned Zapier (zapier.com) and Helium 10 (pages.helium10.com) alongside one real rival. Both run "automation" ads, neither sells what this business sells, and both are obvious the moment you read the domain rather than the copy. Ask what the company at that domain actually sells, not what this one ad says.

⚠️ Returning FEWER than ${want} is correct, and returning ONE is correct when one genuinely competes. Nothing fills the slots you leave empty, so a name you are unsure about is a name on the page. A short list of real rivals is the answer; a padded one is a mistake the owner spots in seconds.

Copy page_name values exactly as written above.`,
  });
  return Array.isArray(object?.chosen) ? object.chosen : [];
}

/** What those brands are doing, read off the ads that will actually be shown. */
async function readCompetitors({ brands, self, business, terms = [], unmetered = true }) {
  const { object } = await generateObjectWithFallback("fast", {
    schema: READ_SCHEMA,
    ...(unmetered ? { unmetered: true } : {}),
    prompt: `The business this read is for:

${self}

These are its competitors and the ads each one is running right now, taken from their own Meta Ad Library pages:

${brands.map((b, i) => `${i + 1}. ${describeCandidate(b)}${statLine(b, terms)}`).join("\n")}

FIRST, check each one belongs. You are seeing what they actually advertise for the first time — the shortlist was built from a keyword search, so a brand can qualify on one stray ad and sell something else entirely. Reject any whose ads are for a different product, a different buyer, or a different market than "${business}". Reject marketplaces, retailers carrying many brands, affiliates and content pages. Return their page_name in the reject list, and leave it empty when all of them belong.

⚠️ THE "MENTION A PHRASE THAT WAS SEARCHED" COUNT IS EVIDENCE, NOT A VERDICT, AND READING IT AS ONE IS A MISTAKE THIS SYSTEM HAS ALREADY MADE. A low count has two completely different causes and only their copy tells you which. A real competitor writes like a marketer — "your workflow is a stack of tabs held together by stress" is exactly what a rival sounds like, and it matches no search phrase at all. An advertiser who wandered in on one stray ad sells something visibly different from everything else they run. Reject the second, keep the first. A HIGH count is not proof of anything either: it is what a keyword-stuffed page looks like. Judge what they sell, and use the count only to decide how hard to look.

SECOND, write ONE read of this competitive set. One or two sentences, no more.

The page already draws the numbers: how many ads each rival keeps live, how many have run past ${PROVEN_DAYS} days, and which format the category buys. Your job is the thing a reader cannot get from a bar — what the SHAPE means for how "${business}" should buy.

The strongest reads say something a stranger could act on this week. "This category finds a message and leaves it running for a year, so you are competing on how good the message is rather than how fast you ship" beats "competitors have proven portfolios".

⚠️ DO NOT REPEAT THE NUMBERS. Every count is already on screen beside your sentence, and a sentence that restates them competes with the chart and loses: a live run wrote "5 running over 30 days (proven)" next to data reading 0 proven, because it re-derived a figure it did not need. Name a brand where naming one helps. Use at most one number, and only if it is load-bearing.

It must be checkable against the numbers above. Do not invent spend, impressions or click-through rates — Meta does not publish them and claiming one would be a lie this reader is equipped to catch. Do not say "top performing"; run length is the only public evidence, so say "longest running".

THIRD, say what "${business}" should take from it. An ad still running after many months is the only durability signal available here, so weight the long runners.`,
  });
  return {
    reject: Array.isArray(object?.reject) ? object.reject : [],
    read: typeof object?.read === "string" ? object.read.trim() : null,
    winners: Array.isArray(object?.winners) ? object.winners : [],
  };
}

/**
 * Look at what these brands are actually selling.
 *
 * ⚠️ COPY LIES AND PICTURES DO NOT. Every gate before this one reads text, and
 * e-commerce ad copy is frequently content-free — "Shop now", "50% off today",
 * "the one thing every owner needs". A brand selling something completely
 * different can pass every keyword check on copy alone, because the copy says
 * nothing either way. The creative always shows the product.
 *
 * ⚠️ ONE IMAGE PER BRAND, NOT ONE PER AD. Three images answers "is this the same
 * kind of product" as well as fifteen would, and this runs for a stranger with
 * no account on an endpoint anyone can hit. The longest-running ad is the one
 * sampled: it is the brand's most durable message and therefore the most
 * representative thing they run.
 *
 * ⚠️ IT CAN ONLY REJECT, NEVER REORDER. A vision model given a ranking job will
 * happily invent a preference; given a yes/no about product category it is
 * answering something it can actually see.
 */
async function visionCheck({ brands, business, self, unmetered = true }) {
  // ⚠️ TOGETHER, NOT ONE AT A TIME. Five posters fetched in series is five round
  // trips to Meta's CDN before the model sees anything, on a call that is itself
  // the last thing between the owner and their report.
  //
  // Fetched here rather than handed over as a url: fbcdn links are signed and a
  // provider-side fetch failing would take the whole call down with it.
  const shots = (await Promise.all(brands.map(async (b) => {
    const url = b.ads.map((a) => a.creative_thumb_url || a.creative_image_url).find(Boolean);
    if (!url) return null;
    const bytes = await fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((b2) => (b2 ? new Uint8Array(b2) : null))
      .catch(() => null);
    return bytes ? { name: b.page_name, bytes } : null;
  }))).filter(Boolean);
  if (!shots.length) return [];

  const content = [{
    type: "text",
    text: `The business this search is for:

${self}

Below is one real ad creative from each brand a search returned as a competitor.

Looking at the PICTURES, name any brand that is selling something a shopper for "${business}" would never be considering. Judge what you can see, not what the ad claims — the copy is often empty of meaning and the image is not.

⚠️ The bar is a CLEAR category mismatch: pet food when the business sells pet furniture, a car when the business sells skincare. Adjacent products in the same aisle are competitors and belong here. So is a plainer version of the same thing, and a fancier one.

Return page_name values exactly as labelled. Return an empty list when all of them are selling something comparable, which is the common case. Do not reject a brand for being more premium, cheaper, or better designed: those are competitors, and they are the interesting ones.`,
  }];
  for (const s2 of shots) {
    content.push({ type: "text", text: `Brand: ${s2.name}` });
    content.push({ type: "image", image: s2.bytes });
  }

  const { object } = await generateObjectWithFallback("fast", {
    schema: z.object({
      reject: z.array(z.string()).describe("page_name of brands selling a different kind of product"),
    }),
    ...(unmetered ? { unmetered: true } : {}),
    messages: [{ role: "user", content }],
  });
  return Array.isArray(object?.reject) ? object.reject : [];
}

/**
 * The ads a brand runs that the report does not show.
 *
 * ⚠️ SLIM, AND DELIBERATELY NOT WHOLE ADS. fetchAdvertiserAds returns thirty per
 * rival and relevantFirst shows five; the other twenty-five used to be dropped,
 * taking their launch dates with them, which is the only reason the report
 * cannot draw how fast a rival ships new creative. What a timeline needs is the
 * date and the format. Carrying the full objects instead would put 150 ad bodies
 * into a lead row on a public endpoint, and mirror nothing renders.
 *
 * ⚠️ IT TRAVELS UNDER ITS OWN KEY, NOT ON THE BRAND. toPublicCompetitors spreads
 * the brand object, so a field added there is a field shipped to a stranger's
 * browser before signup.
 */
const SLIM_KEYS = ["id", "ad_delivery_start_time", "media_type", "variations", "link_domain"];
function unshownAds(all, shown) {
  const on = new Set(shown.map((a) => a.id).filter(Boolean));
  return all
    .filter((a) => a?.id && !on.has(a.id))
    .map((a) => Object.fromEntries(SLIM_KEYS.map((k) => [k, a[k] ?? null])));
}

/** Split the library off a brand, so what reaches a browser stays the brand. */
function splitLibraries(brands) {
  const libraries = [];
  const clean = brands.map(({ _library, ...b }) => {
    if (_library?.length) libraries.push({ page_id: b.page_id, ads: _library });
    return b;
  });
  return { brands: clean, libraries };
}

/**
 * A search that ran and found nobody, with the words it tried.
 *
 * ⚠️ THE SHAPE IS THE SAME AS A FULL RESULT, DELIBERATELY. A caller that has to
 * ask "is this the empty kind" before reading `brands` is a caller that will one
 * day forget to. Everything downstream already reads `brands.length`.
 */
/**
 * ⚠️ AND IT CARRIES THE DISCARDS, BECAUSE AN EMPTY RUN IS THE ONE MOST WORTH
 * DIAGNOSING. "We found nobody" with no record of the sixty advertisers we threw
 * away is the exact hole the ledger was built to close.
 */
const emptyResult = (searched = [], discarded = []) => ({
  keyword: searched[0] || null,
  keywords: searched,
  brands: [],
  discarded,
  market: null,
  read: null,
  winners: [],
});

/**
 * ⚠️ EVERY OPTION DEFAULTS TO WHAT ONBOARDING ALREADY DID. The signed-in panel
 * runs the same engine with a bigger set, a real meter and sometimes a list of
 * brands the owner named — but this function is the pre-signup audition, the
 * highest-stakes surface in the product, so the parameters were added in a shape
 * where calling it the old way is byte-for-byte the old behaviour.
 *
 * @param {number} [maxBrands=3] — how many rivals to end up showing.
 * @param {boolean} [unmetered=true] — false lets the request-scoped meter bill
 *   the four model calls. There is no account to bill before signup, which is
 *   why true is the default here and wrong everywhere else.
 * @param {Array} [named] — advertisers the owner asked for by name
 *   ({ page_id, page_name }). When present the keyword search is skipped
 *   entirely: they already told us who the competitors are.
 * @param {(step: string, detail?: Object) => void} [onProgress] — phase events
 *   for the panel's checklist. Never awaited, never allowed to throw.
 * @param {boolean} [tagAngles=true] — label every ad by angle, hook and offer.
 *   ⚠️ IT USED TO DEFAULT OFF BEFORE SIGNUP, AND THE NUMBERS SAY THAT WAS WRONG.
 *   The reasoning was that /start is the most conversion-sensitive surface in
 *   the product and cannot afford another unmetered call. Measured against
 *   credit_ledger across twelve real runs: a whole run is $0.033 to $0.073, and
 *   tagging is ONE of its seven calls at about $0.007 — now less, since it names
 *   a non-reasoning model. So the saving was under a cent and a few seconds.
 *
 *   What it cost instead was the tease. Without labels there is no offer grid,
 *   no angle findings and no crowded-versus-alone split, so the pre-signup
 *   report loses the sections that show Blot did the afternoon of work an agency
 *   bills for — on the one screen whose entire job is proving that.
 * @param {string} [country="US"] — the market being researched.
 *   ⚠️ IT HAS TO REACH BOTH CALLS OR THE NUMBERS DISAGREE WITH EACH OTHER. The
 *   keyword search was already US-only while the per-advertiser library read
 *   defaulted to every country, so a brand found by a US search was then counted
 *   worldwide. Measured on Allbirds: 0 active US ads, 30 globally — reported as a
 *   busy advertiser in a market it has actually left.
 * @returns {Promise<null | {keyword, keywords: string[], brands: Array, winners: Array}>}
 *   null when the search could not run; `brands: []` when it ran and found none.
 */
export async function researchCompetitors({
  brand,
  businessName,
  host,
  maxBrands = BRANDS,
  unmetered = true,
  named = [],
  keywords = [],
  product = null,
  onProgress = null,
  country = "US",
  tagAngles = true,
}) {
  // A progress callback is a UI convenience on a paid job; a throwing one must
  // not take the research down with it.
  const step = (name, detail) => {
    try {
      onProgress?.(name, detail);
    } catch { /* a broken listener is not the run's problem */ }
  };
  /**
   * ⚠️ SEVERAL TERMS, MERGED, RATHER THAN ONE GOOD ONE. A live probe found that
   * even a correct-looking product term can be worthless: "elevated dog bed"
   * returned thirty ads whose advertisers were blood-pressure and cholesterol
   * affiliates farming the phrase. No single search is safe, however well
   * chosen, so the pool is built from more than one and the model picks
   * competitors out of the union.
   */
  try {
    const self = { brandName: businessName || brand?.analysis?.business_name, host };
    /**
     * ⚠️ BUILT ONCE AND GIVEN TO EVERY JUDGMENT STEP. The pick and the read both
     * decide whether a candidate is a peer, and both used to be told only a name
     * and a category word. Two different descriptions of the same business is
     * two gates that can disagree about who is asking.
     */
    const selfDesc = selfBlock({ brand, businessName, product });
    const searched = [];
    let pool = [];
    let candidates = [];

    /**
     * ⚠️ NAMING BRANDS SKIPS THE SEARCH ENTIRELY, AND SKIPS THE GATES WITH IT.
     * Every filter below this exists to answer "is this stranger actually a
     * competitor" — the two-ad floor, the on-topic check, the vision check, the
     * model's pick. An owner who typed "Rhykin, PuppyPad" has already answered
     * it, with knowledge of their own market that none of those gates have, and
     * a gate that can overrule them is a gate that tells someone their own
     * competitor is not one.
     *
     * ⚠️ A NAMED BRAND WITH NO LIVE ADS IS A FINDING, NOT A FAILURE. Measured on
     * Allbirds: 0 active ads against 12 stopped ones. Dropping them silently
     * would answer "who is Allbirds competing with" with an empty page; keeping
     * them with a zero says the true and more useful thing, which is that they
     * have stopped advertising.
     */
    if (named.length) {
      step("libraries", { total: named.length });
      const brands = await Promise.all(named.map(async (n) => {
        const own = await fetchAdvertiserAds({ pageId: n.page_id, limit: 30, country })
          .catch((err) => {
            console.warn(`[competitors] library fetch for ${n.page_name} failed:`, err.message);
            return null;
          });
        const raw = own?.ads || [];
        const [deduped] = raw.length ? groupByAdvertiser(raw, self) : [];
        const ads = deduped?.ads || raw;
        const shown = relevantFirst(ads, [], ADS_PER_BRAND);
        step("library", { page_name: n.page_name, ad_count: ads.length });
        return {
          page_id: n.page_id,
          page_name: deduped?.page_name || n.page_name,
          ad_count: deduped?.ad_count ?? ads.length,
          link_domain: ads.map(brandDomain).find(Boolean) || null,
          page_url: ads.find((a) => a.page_url)?.page_url || null,
          // No search terms to be relevant to, so relevantFirst falls through to
          // longest-running — which is the right order for a brand you chose.
          ads: shown,
          _library: unshownAds(ads, shown),
          stats: adStats(ads),
        };
      }));

      const withAds = brands.filter((b) => b.ads.length);
      if (!withAds.length) {
        step("done", { brands: 0 });
        return { keyword: null, keywords: [], brands, market: null, read: null, winners: [] };
      }

      step("reading", { brands: withAds.length });
      let read = null;
      let winners = [];
      try {
        const out = await readCompetitors({
          brands: withAds,
          self: selfDesc,
          business: businessName || brand?.analysis?.business_name || "this business",
          terms: searched,
          unmetered,
        });
        read = out.read;
        winners = out.winners;
      } catch (err) {
        console.warn("[competitors] read failed:", err.message);
      }

      let tagged = withAds;
      if (tagAngles) {
        step("angles", { ads: withAds.reduce((n, b) => n + b.ads.length, 0) });
        tagged = await tagAdAngles(withAds, { industry: brand?.analysis?.industry, unmetered });
      }
      // Matched back by name so a named brand with no live ads still travels
      // with its zero rather than being dropped from the set.
      const byName = new Map(tagged.map((b) => [b.page_name, b]));
      const finalBrands = brands.map((b) => byName.get(b.page_name) || b);

      step("done", { brands: finalBrands.length });
      const named_out = splitLibraries(finalBrands);
      return {
        keyword: null,
        keywords: [],
        brands: named_out.brands,
        libraries: named_out.libraries,
        market: marketStats(tagged),
        read,
        winners,
      };
    }

    /**
     * ⚠️ IT STOPS AS SOON AS IT HAS ENOUGH, AND NEVER RUNS MORE THAN THREE
     * ROUNDS. Each round is a fresh set of search terms plus the requests to run
     * them, on a public endpoint with no account behind it — so the loop is
     * written to exit early rather than to be thorough. Most businesses are
     * answered by round one and pay for exactly that.
     *
     * Three is the ceiling because a fourth round has never been the difference
     * between a good answer and a bad one: when two rounds of genuinely
     * different angles cannot find three advertisers, the category is thin on
     * Meta and more searching finds more of nothing. At that point showing what
     * we have, and saying what was searched, beats spending again.
     */
    for (let round = 1; round <= MAX_ROUNDS; round += 1) {
      const usable = candidates.filter(worthShowing).length;
      if (usable >= ENOUGH_CANDIDATES) break;

      /**
       * ⚠️ THE OWNER'S OWN PHRASES GO FIRST, VERBATIM, AND NO MODEL TOUCHES THEM.
       * They know the phrase their rivals bid on; Blot is guessing it from a
       * brand read. Rewriting or "improving" one would spend their round on a
       * near-synonym of their own words, which is exactly the failure the retry
       * prompt already produces on its own ("Atlanta party backdrop rental",
       * "Atlanta event backdrop rental", "party backdrop rental Atlanta" — three
       * searches, three ads).
       *
       * ⚠️ ROUND ONE ONLY. If their phrases come back thin, rounds two and three
       * still widen the way they always did — the alternative is a run that finds
       * nothing and reports nothing because the owner picked one narrow term.
       */
      let terms = round === 1 && keywords.length
        ? keywords
        : await pickSearchTerms(brand, { tried: searched, found: usable, unmetered, product })
          .catch((err) => {
            console.warn("[competitors] term pick failed:", err.message);
            return [];
          });
      if (!terms.length && round === 1) {
        // ⚠️ THE PRODUCT IS THE FALLBACK BEFORE THE BRAND BLURB IS, for the same
        // reason it leads the prompt: a scoped run that loses its model call must
        // not silently widen to the whole catalogue.
        const fallback = product?.title || searchKeyword(brand);
        if (!fallback) return null;
        terms = [fallback];
      }
      /**
       * A repeat term costs a request and adds nothing we do not already hold.
       *
       * ⚠️ COMPARED ON SORTED WORDS, BECAUSE EXACT-STRING MATCHING LET THE RETRY
       * REPHRASE ITSELF PAST THE CHECK. A live run spent all three rounds on
       * "Atlanta party backdrop rental", "Atlanta event backdrop rental" and
       * "party backdrop rental Atlanta" — three searches returning three ads
       * between them. `search_type=keyword_unordered` ignores word order, so
       * those are literally one query, and the retry prompt asking for "different
       * angles, not rewordings" was the only thing enforcing it. It is not
       * enough on its own.
       */
      terms = terms.filter((t) => !searched.some((s2) => termKey(s2) === termKey(t)));
      if (!terms.length) break;
      step("searching", { round, terms });

      /**
       * ⚠️ THE TERMS IN A ROUND GO OUT TOGETHER. They were sequential, and a
       * round of three cost three round trips at roughly seven seconds each on
       * a run somebody is watching — the single largest block of wall time in
       * the feature. Nothing in a round depends on another term in the SAME
       * round; only the next round depends on this one's results, and that
       * ordering is preserved by the loop.
       *
       * The cost is the early exit inside a round: we now always pay for every
       * term we decided to search. At most two extra provider calls, against
       * fourteen seconds saved per round.
       */
      const results = await Promise.all(terms.map((term) => (
        searchAdLibrary({ query: term, limit: SEARCH_LIMIT, country })
          .then((found) => ({ term, ads: found?.ads || [] }))
          .catch((err) => {
            console.warn(`[competitors] search "${term}" failed:`, err.message);
            return { term, ads: [] };
          })
      )));

      for (const { term, ads } of results) {
        if (!ads.length) continue;
        searched.push(term);
        // ⚠️ TAGGED WITH THE SEARCH THAT FOUND IT. Grouping throws away which
        // term each ad came from, and how many DIFFERENT searches surfaced a
        // brand is the cheapest evidence we have that it is real — see termReach.
        pool = [...pool, ...ads.map((a) => ({ ...a, _term: term }))];
      }
      candidates = dedupeAdvertisers(groupByAdvertiser(rankCompetitorAds(pool, 300), self));
    }

    /**
     * ⚠️ "WE LOOKED AND FOUND NOBODY" IS AN ANSWER, AND IT COMES BACK AS A
     * RESULT RATHER THAN AS NULL. Returning null threw away the one thing an
     * empty search still has to say — which words were tried — so the panel
     * could only report "failed", and the visitor was left unable to tell a
     * broken search from a category with no Meta advertisers in it. The terms
     * ride back with an empty `brands`, and the tab says both.
     *
     * Null is still the answer when the search could not be RUN at all (no
     * usable keyword, an exception). That is a failure and reads as one.
     */
    if (!candidates.length) return emptyResult(searched);

    /**
     * ⚠️ EVERY DROP FROM HERE DOWN IS RECORDED. See lib/ads/research/discardLedger:
     * a live run kept 1 of 71 advertisers and left no trace of the other 70, so
     * the funnel could only be read from terminal logs of a finished run.
     */
    const ledger = discardLedger();

    /**
     * ⚠️ THE BAR RUNS BEFORE THE MODEL SEES ANYTHING, NOT ONLY OVER THE BACKFILL.
     * THIS WAS THE BUG. `worthShowing` was consulted for the loop's stop
     * condition and for topping the list up, and nowhere else — so the pick was
     * handed every advertiser in the pool including single-ad affiliates, and
     * whatever it chose shipped unchecked. On the live Lolliday run the two
     * wrong brands had exactly ONE keyword-pool ad each, meaning they could never
     * have been backfilled: the model picked them, out of twelve candidates of
     * which one was real, because it was asked for three.
     *
     * Their ad counts then LOOKED substantial (23 and 12) only because
     * fetchAdvertiserAds reads each winner's own library afterwards. The bar has
     * to be applied to the keyword evidence, which is the only evidence that
     * exists at the moment of choosing.
     */
    const shortlist = shortlistFrom(candidates, ledger);
    if (shortlist.length < MIN_BRANDS) {
      console.warn(
        `[competitors] ${shortlist.length} of ${candidates.length} advertisers were not funnels `
        + `after ${searched.length} searches (${searched.join(", ")}) — reporting none`,
      );
      return emptyResult(searched, ledger.rows());
    }
    console.info(
      `[competitors] shortlist ${shortlist.length} of ${candidates.length} `
      + `(${candidates.filter(worthShowing).length} with 2+ pool ads) after ${searched.length} searches`,
    );

    step("picking", { candidates: shortlist.length });
    /**
     * ⚠️ THE PICK IS NOT SHOWN THE WHOLE SHORTLIST, AND THE LEDGER HAS TO SAY SO.
     * A run with 71 candidates offers the model twelve; the other fifty-nine were
     * never rejected, they were never seen. Recording both as "not picked" would
     * blame the model's judgment for a slice width.
     */
    const offered = shortlist.slice(0, Math.max(12, maxBrands * 3));
    ledger.dropAllExcept(shortlist, offered.map((b) => b.page_name), DISCARD_REASONS.NOT_OFFERED);

    let chosen = [];
    try {
      chosen = await pickCompetitors({
        // Enough to choose from for the number actually being shown.
        candidates: offered,
        want: maxBrands,
        self: selfDesc,
        business: businessName || brand?.analysis?.business_name || "this business",
        unmetered,
      });
    } catch (err) {
      // ⚠️ THE MODEL IS THE JUDGMENT, NOT THE DATA. If it fails we still have
      // real advertisers with real ads, so fall through to ad count rather than
      // losing the tab.
      console.warn("[competitors] pick failed:", err.message);
    }

    /**
     * ⚠️ THE MODEL'S REJECTIONS ARE HONOURED. AN EARLIER VERSION TOPPED THE LIST
     * UP TO THREE FROM WHOEVER RAN THE MOST ADS, AND THAT WAS WRONG IN A WAY
     * THAT ONLY SHOWS UP ON BAD DATA. A live probe of "elevated dog bed" — a
     * sensible term for a pet furniture brand — returned thirty ads from
     * nineteen advertisers, every one a blood-pressure or cholesterol affiliate.
     * The model rejects those; backfilling by ad count put them straight back,
     * because in a farmed pool the spam IS the biggest advertiser.
     *
     * ⚠️ MATCHING IS CASE AND WHITESPACE INSENSITIVE, which is what the backfill
     * was really papering over: "furbo" for "Furbo" dropped out of the map, and
     * a real run showed ONE section because of it.
     */
    const key = (n) => String(n || "").trim().toLowerCase();
    const byName = new Map(shortlist.map((b) => [key(b.page_name), b]));
    const picked = chosen.map((n) => byName.get(key(n))).filter(Boolean);
    /**
     * ⚠️ TOPPED UP ONLY FROM CANDIDATES THAT CLEAR A BAR, NEVER BY AD COUNT
     * ALONE. Ad count was the first version and it was actively harmful: in a
     * keyword farmed by affiliates the spam IS the biggest advertiser, so the
     * backfill put back exactly what the model had just rejected.
     *
     * The bar is what separates a business from a funnel: its own domain (a
     * quiz host or a link-in-bio is not a brand), and more than one live ad (one
     * ad is not evidence of a competitor, it is evidence of an experiment).
     * Live probing produced both failure modes — "Korean Glow Skin Club" on
     * quiz.try-turmskin.com with a single ad, and a cholesterol affiliate
     * network with nineteen.
     *
     * ⚠️ FEWER THAN ${BRANDS} IS STILL AN ALLOWED ANSWER. Two real competitors
     * beat three where the third sells something else.
     */
    const chosenNames = new Set(picked.map((b) => b.page_name));
    // ⚠️ CORROBORATED CANDIDATES FILL FIRST. A brand found by two different
    // phrasings of what this business sells is far likelier to be a rival than
    // one that dominates a single farmed keyword.
    const backfill = shortlist
      .filter((b) => !chosenNames.has(b.page_name))
      .sort((a, b) => termReach(b) - termReach(a));
    /**
     * ⚠️ THE MODEL'S SILENCE IS A REJECTION, AND HONOURING IT IS THE FIX. This
     * used to top the list all the way up to maxBrands from candidates the pick
     * had just declined, which made the pick advisory about ORDER and nothing
     * else — every advertiser on the shortlist shipped anyway. A live florist
     * run put a Chinese wholesale marketplace on the page that way.
     *
     * The backfill survives only to reach the floor, because a report with
     * nothing on it teaches less than one imperfect section. Past that, fewer is
     * the answer the model gave.
     */
    const need = Math.max(0, MIN_BRANDS - picked.length);
    const filled = picked.length
      ? [...picked, ...backfill.slice(0, need)].slice(0, maxBrands)
      : shortlist.slice(0, maxBrands);

    // Everyone the pick saw and did not take. This is usually the biggest
    // bucket by far, and until now it was the invisible one.
    ledger.dropAllExcept(offered, filled.map((b) => b.page_name), DISCARD_REASONS.NOT_PICKED);

    /**
     * ⚠️ NOW GO AND READ EACH BRAND'S ACTUAL LIBRARY. Up to here every ad we
     * hold for a competitor is one that happened to contain our search words —
     * which is how they were FOUND, and a terrible sample of how they ADVERTISE.
     * Measured on Rhykin Pet Co: the keyword search gave 3 ads, their page runs
     * 833. Showing the first three made a serious advertiser look like a hobby,
     * and made their format mix look like whatever the keyword skewed toward.
     *
     * One request per brand SHOWN, so nothing is spent reading a marketplace the
     * pick already rejected. A failed fetch falls back to the keyword ads, which
     * is what this rendered before the per-advertiser read existed.
     */
    step("libraries", { total: filled.length });
    const brands = await Promise.all(filled.map(async (b) => {
      let ads = b.ads;
      let activeCount = b.ad_count;

      if (b.page_id) {
        const own = await fetchAdvertiserAds({ pageId: b.page_id, limit: 30, country })
          .catch((err) => {
            console.warn(`[competitors] library fetch for ${b.page_name} failed:`, err.message);
            return null;
          });
        if (own?.ads?.length) {
          // The same creative-level dedupe the keyword pool gets: a brand
          // running one picture eight times is running one ad.
          const [deduped] = groupByAdvertiser(own.ads, self);
          ads = deduped?.ads || own.ads;
          activeCount = deduped?.ad_count ?? own.ads.length;
        }
      }

      const shown = relevantFirst(ads, searched, ADS_PER_BRAND);

      return {
        page_id: b.page_id,
        /**
         * ⚠️ NORMALIZED HERE AND NOWHERE ELSE, AND THE POSITION MATTERS. A page
         * named after its domain printed "madgicx.com" three times on a live
         * report. Doing it earlier would break `byName`, which the pick's answer
         * is matched against by raw name; doing it later would leave the two
         * gates judging one spelling while the row stores another, and both
         * gates match on page_name.
         */
        page_name: brandDisplayName(b.page_name),
        ad_count: activeCount,
        // Which search surfaced this rival. Grouping discards it, so it is
        // recovered from the keyword-pool ads that entered the shortlist.
        found_by_term: b.ads.map((a) => a?._term).find(Boolean) || null,
        _library: unshownAds(ads, shown),
        // ⚠️ brandDomain, NOT link_domain. A local business with no website
        // points its ads at Facebook, and "FB.COM" under a brand name reads as
        // the brand's website. Better to show none — see NOT_A_BRAND_DOMAIN.
        link_domain: ads.map(brandDomain).find(Boolean)
          || b.ads.map(brandDomain).find(Boolean) || null,
        page_url: ads.find((a) => a.page_url)?.page_url || null,
        // ⚠️ RELEVANCE GATES, LONGEVITY ORDERS. Their whole library's longest
        // runners were a different product entirely — see relevantFirst.
        ads: shown,
        /**
         * ⚠️ COUNTED ON `ads`, WHICH IS THE WHOLE LIBRARY, NOT ON THE FIVE THE
         * LINE ABOVE KEEPS. The charts say "3 of 11 ads have run past 90 days";
         * counting the display slice would say "3 of 5" and quietly overstate
         * how much of a rival's slate is proven.
         */
        stats: adStats(ads),
      };
    }));

    /**
     * ⚠️ THE GATE, AND IT RUNS ON THE REAL LIBRARY RATHER THAN ON THE KEYWORD
     * SAMPLE. A brand qualified because ONE of its ads matched our words;
     * reading its page can reveal that ad was an outlier. Rhykin entered on a
     * cooling mat and turned out to be running a deshedding comb campaign.
     *
     * ⚠️ IT NEVER EMPTIES THE TAB. If every brand fails the check the search
     * itself was wrong, not the brands, and an empty Competitors tab teaches the
     * visitor less than three imperfect ones. Falling back is the honest failure
     * here — this gate exists to drop the odd stray, not to adjudicate a whole
     * bad search.
     */
    /**
     * ⚠️ A GATE MAY THIN THE SET, NEVER GUT IT, AND THAT CEILING IS A BUG FIX.
     * Each gate was individually allowed to drop anything short of everything —
     * and stacked, they took a working three-competitor result down to one on a
     * live run. Three narrow judgments in a row will always find something to
     * object to in each candidate.
     *
     * The reasoning: a gate that wants to reject most of a set is more likely
     * wrong than the set is. Rejecting one of three is a stray being caught;
     * rejecting two of three is a disagreement about what the business sells,
     * and on that question the search plus the pick plus the library read have
     * more evidence than one narrow check.
     */
    const applyGate = (list, rejectedNames, label) => {
      if (!rejectedNames.size) return list;
      const survivors = list.filter((b) => !rejectedNames.has(b.page_name.trim().toLowerCase()));
      if (survivors.length) {
        if (survivors.length < list.length) {
          console.warn(`[competitors] ${label} rejected ${list.length - survivors.length}/${list.length}`);
        }
        return survivors;
      }
      console.warn(`[competitors] ${label} rejected all ${list.length}, ignoring`);
      return list;
    };

    /**
     * ⚠️ THERE IS NO KEYWORD VETO HERE ANY MORE, AND REMOVING IT IS THE FIX. This
     * was `brands.filter(advertisesTheThing)` — a literal word-match, applied
     * AFTER the pick, holding a veto over a model that had just been given every
     * candidate's domain and a full description of the business. It deleted
     * Madgicx, the one genuine rival in a live set, 27 ads, because their copy
     * reads like marketing rather than like a search query; the keyword-stuffed
     * personal brands it kept instead say "AI powered ad optimization" outright.
     * A filter that selects for keyword stuffing and against good creative is
     * doing the opposite of its job.
     *
     * The signal is not lost. onTopicCount rides into the read gate on each
     * brand's stat line, where a model holding the actual copy decides whether
     * "does not use our words" means "sells something else" — which is the
     * distinction the word-match could never make. Facts to the model, judgment
     * from the model, per the two gates below.
     */
    let shown = brands;

    /**
     * ⚠️ THE LAST GATE, AND THE ONLY ONE THAT LOOKS. Everything above reads
     * text; this reads the creative. Same rule as the others: it can drop a
     * stray, never empty the tab — if every brand fails, the search was wrong
     * rather than the brands.
     */
    // Hoisted: whether the two gates AGREE is a stronger signal than either of
    // them alone, and that can only be asked once both have answered.
    /**
     * ⚠️ THE TWO GATES RUN TOGETHER, AND THEY JUDGE THE SAME SET.
     *
     * They were sequential, which cost a full model round trip and quietly
     * weakened the agreement rule below: read only ever saw what vision had
     * already spared, so it could never independently reject the same brand.
     * "Both gates rejected X" was unaskable except in the one case where vision
     * rejected everything and was overruled.
     *
     * Nothing links them. One reads pictures, the other reads copy and numbers,
     * and neither needs the other's answer. Running them on the identical set
     * makes their agreement a real second opinion rather than a leftover.
     *
     * ⚠️ THE PRICE IS THAT THE READ IS WRITTEN ABOUT A BRAND VISION MAY REJECT.
     * That seam already existed and is already documented below for the read's
     * own rejections; this widens it by one gate. A sentence describing a
     * dropped rival is worth less than a round trip on every single run.
     */
    const subject = {
      business: businessName || brand?.analysis?.business_name || "this business",
      self: selfDesc,
      unmetered,
    };
    step("reading", { brands: shown.length });

    const [visionOut, readOut] = await Promise.all([
      visionCheck({ brands: shown, ...subject }).catch((err) => {
        console.warn("[competitors] vision check failed:", err.message);
        return [];
      }),
      readCompetitors({ brands: shown, terms: searched, ...subject }).catch((err) => {
        // The ads still stand on their own. What is lost is the reading, and the
        // wall is not drawn when there is nothing behind it.
        console.warn("[competitors] read failed:", err.message);
        return null;
      }),
    ]);

    const visionRejected = new Set((visionOut || []).map(key));
    const readRejected = new Set((readOut?.reject || []).map(key));
    const read = readOut?.read || null;
    const winners = readOut?.winners || [];

    /**
     * ⚠️ APPLIED IN SEQUENCE EVEN THOUGH THEY RAN TOGETHER, so each gate is
     * still only allowed to thin what reaches it. Vision first, because it
     * judges the product rather than the prose.
     *
     * ⚠️ AND NEVER DOWN TO NOTHING, INDIVIDUALLY. If one check rejects
     * everything, the search was wrong rather than the brands, and an empty tab
     * teaches a reader less than an imperfect section does.
     */
    const beforeVision = shown;
    shown = applyGate(shown, visionRejected, "vision");
    ledger.dropAllExcept(beforeVision, shown.map((b) => b.page_name), DISCARD_REASONS.VISION);

    let kept = applyGate(shown, readRejected, "read");
    ledger.dropAllExcept(shown, kept.map((b) => b.page_name), DISCARD_REASONS.READ);

    /**
     * ⚠️ ONE GATE MAY NOT GUT THE SET. TWO THAT AGREE MAY.
     *
     * applyGate ignores a unanimous rejection on the reasoning that a check
     * wanting to reject everything is likelier wrong than the set is — true of
     * any single narrow judgment. It stops being true when two INDEPENDENT
     * checks reach the same verdict about the same brand: one read the pictures,
     * the other read the copy and the numbers.
     *
     * Measured live on an Atlanta florist scoped to its flower service:
     *   [competitors] vision rejected all 1, ignoring
     *   [competitors] read rejected all 1, ignoring
     * A retail flower shop and garden centre, shown as the rival of an event
     * floral installer, over the objection of both checks. The read even said so
     * out loud: "No ads here actually offer professional services."
     *
     * Reporting nobody is the honest answer there, and it is now an answer this
     * function is allowed to give — see MIN_BRANDS.
     */
    const doubted = (b) => visionRejected.has(key(b.page_name)) && readRejected.has(key(b.page_name));
    if (kept.length && kept.every(doubted)) {
      console.warn(
        `[competitors] vision AND read both rejected all ${kept.length} — reporting none`,
      );
      return emptyResult(searched, ledger.rows());
    }

    // `keyword` stays for rows written before the search took several terms.
    /**
     * ⚠️ TAGGED AFTER THE GATES, NOT BEFORE. Labelling every candidate would pay
     * to analyse advertisers the read is about to reject, and the matrix would
     * then count angles belonging to brands nobody can see on the page.
     */
    if (tagAngles) {
      step("angles", { ads: kept.reduce((n, b) => n + (b.ads?.length || 0), 0) });
      kept = await tagAdAngles(kept, { industry: brand?.analysis?.industry, unmetered });
    }

    step("done", { brands: kept.length });
    console.info(
      `[competitors] kept ${kept.length} of ${candidates.length}; dropped ${ledger.summary()}`,
    );
    const out = splitLibraries(kept);
    return {
      // Who was found and not shown, with the stage that dropped them.
      discarded: ledger.rows(),
      keyword: searched[0] || null,
      keywords: searched,
      brands: out.brands,
      libraries: out.libraries,
      // ⚠️ HOW MANY THE SEARCH FOUND, NOT HOW MANY SURVIVED. Every count in the
      // report is only as good as the set it was measured over, and a reader who
      // cannot see that three rivals came from twelve advertisers will trust a
      // count of three the way they would trust a count of thirty.
      candidates_found: candidates.length,
      /**
       * ⚠️ SUMMED AFTER THE GATES, NOT BEFORE. A brand the vision or read check
       * dropped is not part of the market picture, and totalling `shown` would
       * put the rejected advertiser's ads back into the very charts drawn to
       * describe the set without it.
       */
      market: marketStats(out.brands),
      read,
      winners,
    };
  } catch (err) {
    console.warn("[competitors] search failed:", err.message);
    return null;
  }
}
