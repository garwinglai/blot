/**
 * One keyword search, turned into candidate competitors.
 *
 * ⚠️ PURE, AND THAT IS WHY IT IS ITS OWN FILE. Everything here is a decision
 * about who counts as a competitor and which of their ads to show, and every one
 * of those decisions is wrong in a way that looks fine on screen: the user's own
 * brand listed as their rival, a marketplace that outspends everyone, one ad
 * repeated five times as "five proven ads". None of that throws. Testing it
 * needs no network and no model.
 *
 * ⚠️ IT DOES NOT PICK THE FINAL THREE. It produces candidates in a stable order
 * and hands them on. Choosing between "Furbo" and "Chewy Marketplace" is
 * judgment about the business, which is a model's job, and the model can only
 * choose from what this returns — so it can never name a brand with no ads.
 */

/** Names collapse to compare: casing, punctuation and the legal suffix are noise. */
function normalizeName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|co|corp|company|official|shop|store)\b/g, "")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

/**
 * Is this advertiser the visitor themselves?
 *
 * ⚠️ MATCHED ON THE NAME AND THE DOMAIN, BECAUSE EITHER ALONE MISSES. A brand
 * whose Facebook page is "NomoHaus Pets" does not equal "NomoHaus" as a string,
 * and a page named something unrelated still links to nomohaus.com. Showing
 * someone their own ads back as a competitor is the single most obvious way this
 * feature can look stupid, so it gets two chances to catch it.
 */
function isSelf(ad, { brandName, host }) {
  const page = normalizeName(ad.page_name);
  const self = normalizeName(brandName);
  if (self && page && (page.includes(self) || self.includes(page))) return true;

  if (!host) return false;
  const bare = host.replace(/^www\./i, "").toLowerCase();
  const link = String(ad.ad_creative_link_captions?.[0] || ad.link_url || "").toLowerCase();
  return Boolean(bare && link.includes(bare));
}

/**
 * Group normalized ads by the page that ran them.
 *
 * @param {Array}  ads              normalized ads, already deduped by rankCompetitorAds
 * @param {Object} opts
 * @param {string} opts.brandName   the visitor's own business name
 * @param {string} opts.host        the visitor's own domain
 * @param {number} opts.minAds      an advertiser needs at least this many to be a candidate
 * @returns {Array<{page_id, page_name, ads, ad_count}>} most ads first
 */
/**
 * Same brand, same picture, same ad.
 *
 * ⚠️ TIGHTER THAN rankCompetitorAds ON PURPOSE, AND ONLY HERE. That function
 * keys on the ad COPY, which is right for a research page where two rewrites of
 * one concept are two things worth reading. On this panel it showed a brand's
 * "2 ads running" as the same cat tree twice, because the bodies differed by a
 * few words. A section that shows one creative twice and calls it two ads is
 * making the brand look busier than it is.
 *
 * The creative url is the identity: Meta signs it per asset, so two ads sharing
 * one are the same picture however the copy was edited around it.
 */
/**
 * The first words of an ad's copy, as an identity.
 *
 * ⚠️ THE CREATIVE URL ALONE IS NOT ENOUGH WITHIN ONE BRAND. A real run showed
 * Rhykin Pet Co with five ads, every one of them "The #1 Groomer-Approved
 * Solution for Shedding" at 110 days — five separate video assets cut from one
 * campaign. Distinct files, so the url key kept all five; one message, so the
 * reader sees the same ad five times and learns nothing from four of them.
 *
 * Sixty characters, because a campaign's variants diverge later in the body than
 * they do at the hook, and the hook is what is being compared.
 */
function copyKey(ad) {
  /**
   * ⚠️ THE BODY ALONE, NOT THE HEADLINE WITH IT. A first version keyed on
   * title + body and left The Dog Hub showing what looked like the same ad
   * twice: identical body, headlines "Your Dog's New Safe Space" and "BUY 1,
   * GET 1 FREE TODAY!". Two offers on one message is a real thing a media buyer
   * does — and it is not worth two of five slots on a panel whose cards lead
   * with the body. The reader sees the same words twice and learns nothing from
   * the second.
   */
  const source = ad.ad_creative_bodies?.[0] || ad.ad_creative_link_titles?.[0] || "";
  const copy = String(source)
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return copy.length >= 20 ? copy : null;
}

function creativeKey(ad, index) {
  const asset = ad.creative_video_url || ad.creative_image_url || ad.creative_thumb_url;
  if (asset) {
    // Strip the signature — Meta re-signs the same asset per request, so the
    // query string differs on two references to one image.
    return `${ad.page_id || ad.page_name}::${String(asset).split("?")[0]}`;
  }
  if (ad.id) return `${ad.page_id || ad.page_name}::${ad.id}`;
  /**
   * ⚠️ NO CREATIVE AND NO ID MEANS DO NOT DEDUPE, NOT DEDUPE TO ONE. A first
   * version fell back to `page::undefined`, which made every such ad from a
   * brand collapse into a single entry — turning "this brand runs six ads" into
   * "one", silently, on exactly the ads we know least about. The index makes the
   * key unique so an ad we cannot fingerprint is kept rather than merged.
   */
  return `${ad.page_id || ad.page_name}::__unfingerprintable_${index}`;
}

/**
 * @param {number} [opts.minAds=1] an advertiser needs at least this many ads.
 *   ⚠️ ONE, NOT TWO. It was two, and that is why a real search came back with a
 *   single competitor: in a niche keyword most advertisers surface once, so a
 *   floor of two threw away nearly every candidate before the model could judge
 *   any of them. Quality is the model's job; this filter exists only to drop
 *   advertisers with literally nothing to show.
 */
export function groupByAdvertiser(ads = [], { brandName, host, minAds = 1 } = {}) {
  const byPage = new Map();

  const list = Array.isArray(ads) ? ads : [];
  for (let index = 0; index < list.length; index += 1) {
    const ad = list[index];
    if (!ad || isSelf(ad, { brandName, host }) || isAdvertorial(ad)) continue;
    // page_id is the real identity; the name is a display string an advertiser
    // can change. Falling back to the name keeps a page with no id groupable
    // rather than dropping it.
    const key = ad.page_id || normalizeName(ad.page_name) || null;
    if (!key) continue;
    if (!byPage.has(key)) {
      byPage.set(key, { page_id: ad.page_id || null, page_name: ad.page_name, ads: [], seen: new Set() });
    }
    const bucket = byPage.get(key);
    // Either fingerprint matching is the same ad: one asset reused, or one
    // message cut into several assets. Both are one thing to show.
    const ck = creativeKey(ad, index);
    const kk = copyKey(ad);
    if (bucket.seen.has(ck) || (kk && bucket.seen.has(kk))) continue;
    bucket.seen.add(ck);
    if (kk) bucket.seen.add(kk);
    bucket.ads.push(ad);
  }

  return [...byPage.values()]
    .map(({ seen: _seen, ...b }) => ({ ...b, ad_count: b.ads.length }))
    // ⚠️ AD COUNT IS A CANDIDATE FILTER, NOT THE ANSWER. Running the most ads on
    // a keyword makes an advertiser worth CONSIDERING, and nothing more — the
    // biggest spender is regularly a marketplace or an affiliate. The order here
    // exists so the model sees the strongest candidates first when the list is
    // truncated, not so the top three win.
    .filter((b) => b.ad_count >= minAds)
    .sort((a, b) => b.ad_count - a.ad_count);
}

/**
 * The longest-running ads for one advertiser.
 *
 * ⚠️ LONGEVITY IS THE RIGHT SIGNAL *WITHIN* A BRAND AND THE WRONG ONE ACROSS
 * BRANDS. rankCompetitorAds explains why sorting a whole result page by run time
 * is harmful: it hands slot one to whatever is oldest regardless of topic. Here
 * the topic is already settled — every ad belongs to a brand the model chose —
 * so "still running after N months" is exactly the durability signal we want,
 * and it is the only thing on this page that resembles proof something works.
 * Meta never exposes spend or CTR, so time is all we get.
 */
export function longestRunning(ads = [], limit = 5) {
  const dated = [];
  const undated = [];
  for (const ad of Array.isArray(ads) ? ads : []) {
    const t = Date.parse(ad?.ad_delivery_start_time || "");
    (Number.isFinite(t) ? dated : undated).push({ ad, t });
  }
  dated.sort((a, b) => a.t - b.t); // oldest start = longest run
  return [...dated, ...undated].slice(0, limit).map((x) => x.ad);
}

/** How long an ad has been running, for the card. Null when there is no date. */
export function runningDays(ad, now = Date.now()) {
  const t = Date.parse(ad?.ad_delivery_start_time || "");
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.round((now - t) / 86400000));
}

/**
 * How this brand actually buys: statics, video, or carousels.
 *
 * ⚠️ IT IS A STRATEGY READ, NOT A GARNISH. "Six ads, all video" and "six ads,
 * all catalog carousels" are two different competitors requiring two different
 * answers, and the mix is visible in the Ad Library for free — Meta gives no
 * spend, no impressions and no click-through, so the shape of what somebody
 * runs is most of what can honestly be known about how they run it.
 *
 * Counts only the ads on screen, not the brand's whole library, because those
 * are the ads the reader can check against the number.
 */
export function mediaMix(ads = []) {
  const mix = { video: 0, image: 0, carousel: 0 };
  for (const ad of Array.isArray(ads) ? ads : []) {
    // Falls back to the creative when the format was not recorded — an older
    // stored lead has ads normalized before media_type existed.
    const type = ad?.media_type || (ad?.creative_video_url ? "video" : "image");
    if (mix[type] !== undefined) mix[type] += 1;
  }
  return mix;
}

/** The mix as label/count pairs, most common first, zeroes dropped. */
export function mediaMixPills(ads = []) {
  const mix = mediaMix(ads);
  return [
    { key: "video", count: mix.video, label: mix.video === 1 ? "video" : "videos" },
    { key: "image", count: mix.image, label: mix.image === 1 ? "image" : "images" },
    { key: "carousel", count: mix.carousel, label: mix.carousel === 1 ? "carousel" : "carousels" },
  ].filter((p) => p.count > 0).sort((a, b) => b.count - a.count);
}

/**
 * Two pages, one advertiser.
 *
 * ⚠️ A BRAND'S CONTENT PAGE IS NOT A SECOND COMPETITOR. A real run returned
 * "Rhykin Pet Co" and "Pet Health Insiders" as two of the three competitors —
 * both pointing at RHYKIN.COM. The second is Rhykin's own advertorial page, so
 * one advertiser took two of the three slots and pushed a genuine rival off the
 * page entirely.
 *
 * The destination domain is the identity that survives this: a company can run
 * any number of Facebook pages, and they all have to send traffic somewhere it
 * owns. Meta shows that domain in the Ad Library for exactly this reason.
 *
 * ⚠️ THE PAGE WITH MORE ADS WINS, NOT THE ONE SEEN FIRST. It is the one with
 * more to show, and on the evidence it is usually the real brand page rather
 * than the content front.
 */
/**
 * Domains that identify nobody.
 *
 * ⚠️ A LOCAL SERVICE BUSINESS OFTEN HAS NO WEBSITE, AND ITS ADS POINT AT
 * FACEBOOK. Probing junk removal returned "Kick It Junk Removal" and "Cheyenne
 * Hauling" both on FB.COM — two entirely different companies. Collapsing them
 * as one advertiser would delete a real competitor, which is the exact opposite
 * of the bug dedupeAdvertisers exists to fix. A form host (Fierce45 pointed at
 * forms.cloud.microsoft) and a link-in-bio service are the same problem.
 *
 * So these are treated as "no domain": they are never a reason to merge, and
 * never shown as a brand's website.
 */
const NOT_A_BRAND_DOMAIN = new Set([
  "fb.com", "fb.me", "facebook.com", "m.facebook.com", "instagram.com",
  "linktr.ee", "bit.ly", "forms.cloud.microsoft", "docs.google.com",
  "wa.me", "api.whatsapp.com", "messenger.com", "youtube.com",
  // Link shorteners and affiliate redirectors. geni.us surfaced live as a
  // "competitor's website", which tells the reader nothing about who they are.
  "geni.us", "shorturl.at", "tinyurl.com", "rebrand.ly", "lnk.to",
]);

/**
 * Country-code endings that mean "this advertiser is selling somewhere else".
 *
 * ⚠️ A US SEARCH STILL RETURNS ADVERTISERS AIMED AT OTHER MARKETS, and repeated
 * probing of a US skincare brand surfaced Olay pointing at shopee.ph and
 * Typology at de.typology.com. Both are real companies running real ads, and
 * neither competes for this business's customers — a US owner cannot learn
 * their pricing, their offer or their landing page from a Philippine
 * marketplace listing.
 *
 * ⚠️ .co, .io, .ai AND .me ARE DELIBERATELY ABSENT. They read as country codes
 * and are used as generic ones — pelsbarn.co is a US brand, and rejecting it
 * would delete a genuine competitor to catch a rarer mistake.
 */
const FOREIGN_TLDS = new Set([
  "ph", "de", "fr", "in", "br", "mx", "au", "nz", "za", "id", "my", "th",
  "vn", "jp", "kr", "cn", "ru", "pl", "es", "it", "nl", "se", "no", "dk",
  "fi", "gr", "pt", "tr", "ae", "sa", "il", "ar", "cl", "pe", "ua", "cz",
]);

/** Is this advertiser selling into a different market than the visitor? */
export function looksForeign(domain) {
  if (!domain) return false;
  const host = String(domain).toLowerCase();
  const parts = host.split(".");
  if (FOREIGN_TLDS.has(parts[parts.length - 1])) return true;
  // A localised subdomain says the same thing: de.typology.com is Typology
  // Germany, which is not who a US brand is bidding against.
  return parts.length > 2 && FOREIGN_TLDS.has(parts[0]);
}

/**
 * Does this advertiser look like a funnel rather than a business?
 *
 * ⚠️ THIS REPLACES "MUST HAVE ITS OWN DOMAIN", WHICH DELETED NINE OF TEN REAL
 * LOCAL FLORISTS. Measured live: "shortlist 1 of 10". Requiring a brand domain
 * was meant to catch a quiz host on quiz.try-turmskin.com, and it does — but a
 * local business boosts posts with no link at all, or points at its Facebook
 * page because it has no website. NOT_A_BRAND_DOMAIN says so in its own comment,
 * two functions above, and then brandDomain was used as a qualification test
 * anyway. A shop with no website is still a rival.
 *
 * So the test is the DESTINATION'S CHARACTER, not its absence. A shortener or a
 * quiz/landing subdomain is somebody running a funnel. Facebook, Instagram and
 * no link at all are somebody running a business.
 */
const FUNNEL_PREFIX = /^(quiz|try|go|get|offer|offers|lp|click|track|start|join|apply|vsl)\./;
const SHORTENERS = new Set([
  "geni.us", "shorturl.at", "tinyurl.com", "rebrand.ly", "lnk.to", "bit.ly",
]);

export function looksLikeFunnel(ads = []) {
  const domains = [...new Set((Array.isArray(ads) ? ads : [])
    .map((a) => String(a?.link_domain || "").toLowerCase().replace(/^www\./, ""))
    .filter(Boolean))];
  // No link anywhere is a boosted post, which is how a local business advertises.
  if (!domains.length) return false;
  return domains.every((d) => SHORTENERS.has(d) || FUNNEL_PREFIX.test(d));
}

export function brandDomain(ad) {
  const raw = ad?.link_domain;
  if (!raw) return null;
  const lower = String(raw).toLowerCase();
  return NOT_A_BRAND_DOMAIN.has(lower) ? null : lower;
}

/**
 * Is this ad selling to a customer, or hiring one?
 *
 * ⚠️ RECRUITMENT ADS ARE NOT COMPETITIVE CREATIVE, AND LOCAL SERVICES RUN A LOT
 * OF THEM. Probing a Denver pilates studio returned "NOW HIRING COACHES AND A
 * STUDIO MANAGER" and "looking for passionate Pilates instructors" among the
 * five ads shown — a reader studying how rivals sell classes was handed their
 * job postings. They are the same advertiser and the same budget, so nothing
 * upstream separates them; only the copy does.
 */
export function isRecruitmentAd(ad) {
  const text = `${ad?.ad_creative_bodies?.[0] || ""} ${ad?.ad_creative_link_titles?.[0] || ""}`.toLowerCase();
  if (!text.trim()) return false;
  return /\b(now hiring|we're hiring|we are hiring|join our team|apply (now|today)|hiring|job opening|is looking for (a|an|passionate)|accepting applications)\b/.test(text);
}

/**
 * Is this ad selling anything, or is it buying the page a follower?
 *
 * ⚠️ A PAGE-LIKE AD CAN BE A RIVAL'S OLDEST RUNNER AND THEREFORE ANCHOR THE
 * WHOLE DURABILITY READ. Rockcastle Florist's slot-one ad was a "Like Page"
 * promo pointing at facebook.com, running 1,863 days — five years of somebody
 * paying a few dollars a week for followers. Longevity ordering handed it the
 * first card, it produced the run's entire `longest_days`, and the angle tagger
 * labelled it "Speed", which is a selling angle a page ad does not have.
 *
 * ⚠️ THE CTA IS THE TEST, NEVER THE DOMAIN. A local service business often has
 * no website and points its real ads at Facebook — NOT_A_BRAND_DOMAIN exists
 * because of exactly that. "Like Page" is what separates promoting the page from
 * selling through it, and it means the same thing whatever the ad links to.
 */
const PAGE_CTAS = new Set(["like page", "follow page", "follow", "like"]);

export function isPageLikeAd(ad) {
  return PAGE_CTAS.has(String(ad?.cta_text || "").trim().toLowerCase());
}

/**
 * The length above which an "ad" is a long-form advertorial, not competitive creative.
 *
 * ⚠️ THIS IS A RETRIEVAL FIX, NOT A TASTE ONE, AND IT IS THE CHEAPEST DEFENCE WE
 * HAVE AGAINST THE WORST FAILURE THIS FEATURE HAS. `keyword_unordered` is a
 * literal AND-match over ad copy with NO length normalisation, so a 20,000
 * character supplement advertorial contains nearly every common English word and
 * therefore matches nearly every query built from ordinary ones. Measured on a
 * live Lolliday run: "Atlanta birthday party" returned 29 ads with a MEDIAN body
 * of 19,735 characters — twenty of them advertorials — while "Atlanta party
 * rentals" returned a median of 438 and the real vendors.
 *
 * ⚠️ THE SEPARATION IS WIDE, WHICH IS WHY A FIXED NUMBER IS SAFE HERE. Across
 * every ad shown in three real runs, genuine advertisers topped out at 810
 * characters (Jumptastic 432-810, Bounce House Atlanta 411-518, Bear Ridge
 * Paintball 324-636) and the advertorials bottomed out at 1,743 (Ageless Beauty
 * Secrets 1,743-12,261, The Vascular Standard 3,991-29,590). Broader probing put
 * the longest legitimate local ad at 1,179. 1,500 sits in the gap.
 *
 * ⚠️ PER AD, NOT PER ADVERTISER, SO A MIXED BRAND SURVIVES ON ITS SHORTER ADS. A
 * real business that runs one long-form ad keeps its other creative and stays a
 * candidate. An advertorial farm runs nothing BUT these, so it loses every ad and
 * falls out of the pool on the minAds floor — which is the intended effect.
 */
const MAX_AD_BODY = 1500;

/** Is this a long-form advertorial farming the keyword rather than an ad? */
export function isAdvertorial(ad) {
  return (ad?.ad_creative_bodies?.[0] || "").length > MAX_AD_BODY;
}

/** An ad with nothing written on it teaches nothing and costs a slot. */
export function hasCopy(ad) {
  const text = `${ad?.ad_creative_bodies?.[0] || ""} ${ad?.ad_creative_link_titles?.[0] || ""}`.trim();
  return text.length >= 12;
}

export function dedupeAdvertisers(brands = []) {
  const byDomain = new Map();
  const out = [];

  for (const b of Array.isArray(brands) ? brands : []) {
    const domain = (b.ads || []).map(brandDomain).find(Boolean) || null;
    // ⚠️ DROPPED ENTIRELY, NOT MERGED. An advertiser selling into another market
    // is not a duplicate of anything, it is simply not a competitor here.
    if (looksForeign(domain)) continue;
    if (!domain) { out.push(b); continue; }

    const seen = byDomain.get(domain);
    if (!seen) {
      byDomain.set(domain, b);
      out.push(b);
      continue;
    }
    if ((b.ad_count || 0) > (seen.ad_count || 0)) {
      out[out.indexOf(seen)] = b;
      byDomain.set(domain, b);
    }
  }
  return out;
}

/**
 * The ads worth showing for a brand, given what we were looking for.
 *
 * ⚠️ LONGEST-RUNNING ACROSS A WHOLE LIBRARY IS THE WRONG QUESTION, AND A REAL RUN
 * PROVED IT. We found Rhykin Pet Co by searching "pet cooling mat", then read
 * their page and showed their five longest runners — which were all deshedding
 * combs. True, durable, and about a product the visitor does not sell. The
 * reader was looking at a competitor's grooming campaign under a heading about
 * their own cooling mats.
 *
 * So relevance gates and longevity orders, rather than longevity alone. An ad
 * that mentions what we searched for goes first; the rest fill the remaining
 * slots so a brand is never left looking emptier than it is.
 */
export function relevantFirst(ads = [], terms = [], limit = 5) {
  // ⚠️ FILTERED BEFORE ANYTHING IS RANKED. A hiring ad that has run for a year
  // is a durable hiring ad, so longevity ordering promotes exactly the ones a
  // reader least wants to see. A five-year "Like Page" ad is the same problem
  // wearing a different CTA — see isPageLikeAd.
  const usable = (Array.isArray(ads) ? ads : [])
    .filter((a) => hasCopy(a) && !isRecruitmentAd(a) && !isPageLikeAd(a));
  const pool = usable.length ? usable : ads;

  const words = terms
    .flatMap((t) => String(t).toLowerCase().split(/\s+/))
    .filter((w) => w.length > 3);

  if (!words.length) return longestRunning(pool, limit);

  const hits = [];
  const rest = [];
  for (const ad of pool) {
    const text = `${ad.ad_creative_bodies?.[0] || ""} ${ad.ad_creative_link_titles?.[0] || ""}`.toLowerCase();
    (words.some((w) => text.includes(w)) ? hits : rest).push(ad);
  }

  const picked = longestRunning(hits, limit);
  return picked.length >= limit ? picked : [...picked, ...longestRunning(rest, limit - picked.length)];
}

/**
 * Does this brand advertise the thing we searched for, at all?
 *
 * ⚠️ THE LAST GATE BEFORE A BRAND IS SHOWN, AND IT RUNS ON THEIR REAL LIBRARY
 * RATHER THAN ON THE KEYWORD SAMPLE. A brand enters the pool because ONE of its
 * ads contained our words. Reading their page can then reveal that ad was an
 * outlier and the other twenty are about something else entirely — which is how
 * a pet furniture search produced a deshedding comb campaign.
 *
 * `relevantFirst` orders around that problem; this one answers whether the brand
 * should be on the page at all. They are different questions and both are needed:
 * ordering a set that should not exist still shows it.
 */
/**
 * ⚠️ EVERY WORD OF ONE TERM, NOT ANY WORD OF ANY TERM, AND THAT WAS THE BUG THAT
 * PUT A CHINESE WHOLESALE MARKETPLACE IN FRONT OF AN ATLANTA FLORIST. The old
 * version flattened all the searched phrases into one bag of tokens over three
 * characters and counted a brand if ONE ad contained ONE of them. Searching
 * "flower shop" and "flower delivery" put "shop" and "delivery" in that bag, and
 * every Alibaba ad says "Shop smarter" or "Fast 7-day delivery". Two unrelated
 * tokens carried it through a check whose whole job was to catch it.
 *
 * A term is a phrase, so matching it means matching all of it. "flower shop"
 * needs "flower" AND "shop" in the same ad, which Alibaba never has.
 *
 * ⚠️ IT COUNTS NOW, IT DOES NOT JUDGE, AND THAT CHANGE COST US THE ONE RIGHT
 * ANSWER TO LEARN. This was `advertisesTheThing`, a boolean gate with a
 * one-fifth threshold, applied AFTER the pick — so a literal word-match held a
 * veto over a model that had just been given the domain and a full description
 * of the business. Measured live: it deleted Madgicx, the single genuine rival
 * in the set, 27 ads, because their copy reads "Your workflow right now is just
 * a stack of tabs held together by stress" and contains none of the searched
 * jargon. The keyword-stuffed info-marketers it kept instead say "AI powered ad
 * optimization" outright.
 *
 * The share is real evidence — Rhykin entered on one cooling mat and was running
 * a deshedding comb campaign — but it cannot tell "sells something else" from
 * "writes like a human". A model reading the actual copy can, so the count is
 * handed to the read gate as a fact and the decision stays there.
 *
 * @returns {{hits: number, total: number}} ads mentioning a searched phrase, of all
 */
export function onTopicCount(ads = [], terms = []) {
  const phrases = (Array.isArray(terms) ? terms : [])
    .map((t) => String(t).toLowerCase().split(/\s+/).filter((w) => w.length > 3))
    .filter((ws) => ws.length);

  const list = Array.isArray(ads) ? ads : [];
  if (!phrases.length) return { hits: list.length, total: list.length };

  const hits = list.filter((ad) => {
    const text = `${ad?.ad_creative_bodies?.[0] || ""} ${ad?.ad_creative_link_titles?.[0] || ""}`.toLowerCase();
    return phrases.some((ws) => ws.every((w) => text.includes(w)));
  });

  return { hits: hits.length, total: list.length };
}

/**
 * How many different searches found this brand.
 *
 * ⚠️ THE CHEAPEST SIGNAL WE HAVE THAT SOMEBODY IS REAL, AND IT COSTS NOTHING
 * BECAUSE WE ALREADY RUN TWO SEARCHES. An affiliate network farms one phrase; a
 * genuine competitor sells the product, so it shows up under several ways of
 * describing that product. Live: the cholesterol network dominated "elevated dog
 * bed" and appeared under nothing else, while Rhykin and Pelsbarn surfaced under
 * both cooling-mat phrasings.
 *
 * Recorded per ad at merge time, because grouping discards which search each ad
 * came from.
 */
export function termReach(brand) {
  const terms = new Set((brand?.ads || []).map((a) => a?._term).filter(Boolean));
  return terms.size;
}
