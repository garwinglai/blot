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
 * ⚠️ UNMETERED, DELIBERATELY. There is no account to bill. What bounds it is the
 * per-IP limit on lead creation (3/hour, 10/day) and the ONBOARDING_ANALYSES
 * daily cap, the same two that bound the brand read. Listed in
 * lib/billing/__tests__/meterCoverage.test.js under UNMETERED_BY_DESIGN.
 */

import { z } from "zod";
import { fetchAdvertiserAds, searchAdLibrary } from "@/services/scrapeCreators/adLibrary";
import { rankCompetitorAds } from "@/lib/ads/research/rankCompetitorAds";
import {
  advertisesTheThing, brandDomain, dedupeAdvertisers, groupByAdvertiser, longestRunning,
  mediaMix, relevantFirst, runningDays, termReach,
} from "@/lib/ads/research/groupByAdvertiser";
import {
  BUILDING_DAYS, PROVEN_DAYS, adStats, marketStats,
} from "@/lib/ads/research/competitorStats";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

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
const MIN_BRANDS = 2;
const ADS_PER_BRAND = 5;
const SEARCH_LIMIT = 50;
const MAX_ROUNDS = 3;

/** Two searches whose words match in any order are one search. */
const termKey = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ")
  .split(/\s+/).filter(Boolean).sort().join(" ");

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
 * The bar for counting toward "enough". Its own domain separates a business
 * from a funnel; more than one live ad separates a competitor from an
 * experiment. Both failure modes were found live — a quiz host with a single
 * ad, and an affiliate network with nineteen.
 */
const worthShowing = (b) => (b.ad_count || 0) >= 2 && b.ads.some((a) => brandDomain(a));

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
function diagnose(tried) {
  return `The likeliest reason: those phrases are not what a vendor in this trade writes on an ad.`
    + ` Either they were too narrow to appear in anyone's copy (like "custom balloon arch Atlanta", which returned 1 ad),`
    + ` or they were built from everyday occasion words that long-form advertorials also contain (like "Atlanta kids party package", which returned 24 ads that were almost all supplement funnels).`
    + ` Name the TRADE this time, the way a business in it would describe itself in a directory.`;
}

async function pickSearchTerms(brand, { tried = [], found = 0 } = {}) {
  const a = brand?.analysis || {};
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
    unmetered: true,
    prompt: `A business describes itself like this:

Name: ${a.business_name || "unknown"}
Category: ${a.industry || "unknown"}
What they sell: ${a.business_description || a.tagline || "unknown"}

Give 2 or 3 short phrases to search Meta's Ad Library with, to find the OTHER brands advertising the same kind of product.

Rules that matter, each one learned from a search that failed:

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

8. If the description names a CITY or region, put it in every term. A Denver pilates studio competes with Denver studios, not with NordicTrack and a national gym chain — and dropping the city is exactly what returned those. Measured: "Denver reformer pilates" returns local studios, "reformer pilates classes" returns equipment brands.`,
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
  const source = a.business_description || a.value_props?.[0] || a.tagline || "";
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
  reads: z
    .array(
      z.object({
        chart: z.enum(["slate", "runners", "format"]).describe("Which chart this belongs to"),
        read: z.string().describe("One sentence. What a media buyer should take from this chart, said to this business. No invented spend, impressions or click-through."),
      }),
    )
    .describe("Exactly three reads, one per chart: slate, runners, format"),
  /**
   * ⚠️ WALLED. The difference between this and `snapshot` is observation versus
   * instruction: the snapshot says what competitors are doing, this says what
   * THIS business should do about it. leadStore.toPublicCompetitors strips it.
   */
  winners: z
    .array(
      z.object({
        pattern: z.string().describe("What repeats across the longest-running ads. One sentence."),
        why: z.string().describe("Why it keeps working, in plain language."),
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
function statLine(b) {
  const st = b.stats;
  if (!st) return "";
  const d = st.durability || {};
  return `\n     ${st.live} live ads · ${d.proven || 0} past ${PROVEN_DAYS} days, ${d.building || 0} past ${BUILDING_DAYS}, ${d.testing || 0} newer`
    + ` · longest ${st.longest_days ?? "unknown"} days`
    + ` · ${st.formats.video} video / ${st.formats.image} image / ${st.formats.carousel} carousel`
    + (st.variations ? ` · ${st.variations} creative variations` : "");
}

function describe(b) {
  const mix = mediaMix(b.ads);
  const runs = b.ads.map((a) => runningDays(a)).filter((d) => d != null).sort((x, y) => y - x);
  const sample = b.ads
    .slice(0, 4)
    .map((a) => (a.ad_creative_bodies?.[0] || a.ad_creative_link_titles?.[0] || "").slice(0, 140))
    .filter(Boolean)
    .join(" | ");
  return `${b.page_name} — ${b.ad_count} active ads (${mix.video} video, ${mix.image} image, ${mix.carousel} carousel)`
    + `${runs.length ? `, longest running ${runs[0]} days` : ""}`
    + ` — ${sample || "no ad copy"}`;
}

/** Which of these advertisers are actually competitors. */
async function pickCompetitors({ candidates, business, industry }) {
  const { object } = await generateObjectWithFallback("fast", {
    schema: PICK_SCHEMA,
    unmetered: true,
    prompt: `A business called "${business}" sells in the ${industry || "unknown"} category.

These advertisers all run Meta ads on the same search terms:

${candidates.map((b, i) => `${i + 1}. ${describe(b)}`).join("\n")}

Pick the ${BRANDS} that a competent media buyer would call this business's real competitors. Prefer brands selling a comparable product to a comparable buyer. Skip marketplaces, retailers carrying many brands, affiliates, drop-shippers and content pages, even when they run the most ads.

⚠️ Returning FEWER than ${BRANDS} is correct when fewer than ${BRANDS} genuinely compete with this business. A list padded with a marketplace is worse than a short list.

Copy page_name values exactly as written above.`,
  });
  return Array.isArray(object?.chosen) ? object.chosen : [];
}

/** What those brands are doing, read off the ads that will actually be shown. */
async function readCompetitors({ brands, business, industry }) {
  const { object } = await generateObjectWithFallback("fast", {
    schema: READ_SCHEMA,
    unmetered: true,
    prompt: `A business called "${business}" sells in the ${industry || "unknown"} category.

These are its competitors and the ads each one is running right now, taken from their own Meta Ad Library pages:

${brands.map((b, i) => `${i + 1}. ${describe(b)}${statLine(b)}`).join("\n")}

FIRST, check each one belongs. You are seeing what they actually advertise for the first time — the shortlist was built from a keyword search, so a brand can qualify on one stray ad and sell something else entirely. Reject any whose ads are for a different product, a different buyer, or a different market than "${business}". Reject marketplaces, retailers carrying many brands, affiliates and content pages. Return their page_name in the reject list, and leave it empty when all of them belong.

SECOND, write ONE sentence over each of the three charts this page draws. The numbers are already computed and shown — do not restate them, say what they MEAN to a media buyer running this business:

  slate — one bar per rival: how many ads they keep live, split by how long each has run. The read is about the creative cadence this business has to match, and how much of what it is looking at is proven rather than still being tested.
  runners — the individual longest-running ads on the page, against a ${PROVEN_DAYS} day line. The read is about which specific concepts have survived, since an ad nobody has switched off is the only evidence of durability that exists here.
  format — the video / image / carousel split across the whole set. The read is about which format the category has actually committed to, and what choosing the other one means for this business.

⚠️ DO NOT REPEAT THE NUMBERS. Every count above is already drawn on the chart the sentence sits under, and a sentence that restates them competes with the chart and loses: a live run wrote "5 running over 30 days (proven)" under a chart reading 0 proven, because it re-derived a figure it did not need. Name a brand where naming one helps, and otherwise write about what the shape MEANS. If a number is genuinely load-bearing, use at most one.

Every sentence must be checkable against the numbers above. Do not invent spend, impressions or click-through rates — Meta does not publish them and claiming one would be a lie this reader is equipped to catch. Do not say "top performing"; run length is the only public evidence, so say "longest running".

THIRD, say what "${business}" should take from it. An ad still running after many months is the only durability signal available here, so weight the long runners.`,
  });
  return {
    reject: Array.isArray(object?.reject) ? object.reject : [],
    reads: Array.isArray(object?.reads) ? object.reads : [],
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
async function visionCheck({ brands, business, industry }) {
  const shots = [];
  for (const b of brands) {
    const url = b.ads.map((a) => a.creative_thumb_url || a.creative_image_url).find(Boolean);
    if (!url) continue;
    // Fetched here rather than handed over as a url: fbcdn links are signed and
    // a provider-side fetch failing would take the whole call down with it.
    const bytes = await fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((b2) => (b2 ? new Uint8Array(b2) : null))
      .catch(() => null);
    if (bytes) shots.push({ name: b.page_name, bytes });
  }
  if (!shots.length) return [];

  const content = [{
    type: "text",
    text: `"${business}" sells in the ${industry || "unknown"} category. Below is one real ad creative from each brand a search returned as a competitor.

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
    unmetered: true,
    messages: [{ role: "user", content }],
  });
  return Array.isArray(object?.reject) ? object.reject : [];
}

/**
 * @returns {Promise<null | {keyword, brands: Array, winners: Array}>}
 */
export async function researchCompetitors({ brand, businessName, host }) {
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
    const searched = [];
    let pool = [];
    let candidates = [];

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

      let terms = await pickSearchTerms(brand, { tried: searched, found: usable })
        .catch((err) => {
          console.warn("[competitors] term pick failed:", err.message);
          return [];
        });
      if (!terms.length && round === 1) {
        const fallback = searchKeyword(brand);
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

      for (const term of terms) {
        const found = await searchAdLibrary({ query: term, limit: SEARCH_LIMIT }).catch((err) => {
          console.warn(`[competitors] search "${term}" failed:`, err.message);
          return null;
        });
        if (!found?.ads?.length) continue;

        searched.push(term);
        // ⚠️ TAGGED WITH THE SEARCH THAT FOUND IT. Grouping throws away which
        // term each ad came from, and how many DIFFERENT searches surfaced a
        // brand is the cheapest evidence we have that it is real — see termReach.
        pool = [...pool, ...found.ads.map((a) => ({ ...a, _term: term }))];
        candidates = dedupeAdvertisers(groupByAdvertiser(rankCompetitorAds(pool, 300), self));

        // ⚠️ ENOUGH TO CHOOSE FROM, NOT ENOUGH TO SHOW. Handing the model exactly
        // three candidates is a formality rather than a choice, and it is how a
        // marketplace ends up on the page.
        if (candidates.filter(worthShowing).length >= ENOUGH_CANDIDATES && searched.length >= 2) break;
      }
    }

    if (!candidates.length) return null;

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
    const shortlist = candidates.filter(worthShowing);
    if (shortlist.length < MIN_BRANDS) {
      console.warn(
        `[competitors] only ${shortlist.length} of ${candidates.length} advertisers cleared the bar `
        + `after ${searched.length} searches (${searched.join(", ")}) — reporting none`,
      );
      return null;
    }

    let chosen = [];
    try {
      chosen = await pickCompetitors({
        candidates: shortlist.slice(0, 12),
        business: businessName || brand?.analysis?.business_name || "this business",
        industry: brand?.analysis?.industry,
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
    const filled = picked.length
      ? [...picked, ...backfill].slice(0, BRANDS)
      : shortlist.slice(0, BRANDS);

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
    const brands = await Promise.all(filled.map(async (b) => {
      let ads = b.ads;
      let activeCount = b.ad_count;

      if (b.page_id) {
        const own = await fetchAdvertiserAds({ pageId: b.page_id, limit: 30 })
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

      return {
        page_id: b.page_id,
        page_name: b.page_name,
        ad_count: activeCount,
        // ⚠️ brandDomain, NOT link_domain. A local business with no website
        // points its ads at Facebook, and "FB.COM" under a brand name reads as
        // the brand's website. Better to show none — see NOT_A_BRAND_DOMAIN.
        link_domain: ads.map(brandDomain).find(Boolean)
          || b.ads.map(brandDomain).find(Boolean) || null,
        page_url: ads.find((a) => a.page_url)?.page_url || null,
        // ⚠️ RELEVANCE GATES, LONGEVITY ORDERS. Their whole library's longest
        // runners were a different product entirely — see relevantFirst.
        ads: relevantFirst(ads, searched, ADS_PER_BRAND),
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

    const onTopic = brands.filter((b) => advertisesTheThing(b.ads, searched));
    let shown = onTopic.length ? onTopic : brands;

    /**
     * ⚠️ THE LAST GATE, AND THE ONLY ONE THAT LOOKS. Everything above reads
     * text; this reads the creative. Same rule as the others: it can drop a
     * stray, never empty the tab — if every brand fails, the search was wrong
     * rather than the brands.
     */
    try {
      const rejected = new Set(
        (await visionCheck({
          brands: shown,
          business: businessName || brand?.analysis?.business_name || "this business",
          industry: brand?.analysis?.industry,
        })).map((n) => String(n).trim().toLowerCase()),
      );
      shown = applyGate(shown, rejected, "vision");
    } catch (err) {
      console.warn("[competitors] vision check failed:", err.message);
    }

    // ⚠️ READ AFTER THE FETCH, so the snapshot describes the ads on screen. The
    // heading says "what the ads above say"; before this split it was written
    // from the keyword sample, which is a different set of ads entirely.
    let reads = [];
    let winners = [];
    let kept = shown;
    try {
      const read = await readCompetitors({
        brands: shown,
        business: businessName || brand?.analysis?.business_name || "this business",
        industry: brand?.analysis?.industry,
      });
      reads = read.reads;
      winners = read.winners;

      /**
       * ⚠️ THE REJECTION IS HONOURED, BUT NEVER DOWN TO NOTHING. If the model
       * rejects everything the search was wrong rather than the brands, and an
       * empty Competitors tab teaches a visitor less than three imperfect
       * sections do. Same reasoning as the structural gate above.
       *
       * ⚠️ AND THE SNAPSHOT IS THEN STALE FOR THE DROPPED BRAND — it was written
       * before the rejection was known. That is the price of one call instead of
       * two; the snapshot describes the set it was given, and dropping a brand
       * from the grid while a card still mentions it is the one visible seam
       * here. Rare enough to accept, and named so the next person knows it was a
       * decision rather than an oversight.
       */
      kept = applyGate(shown, new Set(read.reject.map((n) => String(n).trim().toLowerCase())), "read");
    } catch (err) {
      // The ads still stand on their own. What is lost is the reading, and the
      // wall is not drawn when there is nothing behind it.
      console.warn("[competitors] read failed:", err.message);
    }

    // `keyword` stays for rows written before the search took several terms.
    return {
      keyword: searched[0] || null,
      keywords: searched,
      brands: kept,
      /**
       * ⚠️ SUMMED AFTER THE GATES, NOT BEFORE. A brand the vision or read check
       * dropped is not part of the market picture, and totalling `shown` would
       * put the rejected advertiser's ads back into the very charts drawn to
       * describe the set without it.
       */
      market: marketStats(kept),
      reads,
      winners,
    };
  } catch (err) {
    console.warn("[competitors] search failed:", err.message);
    return null;
  }
}
