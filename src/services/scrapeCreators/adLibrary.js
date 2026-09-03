/**
 * Meta Ad Library via ScrapeCreators.
 *
 * Why not the official Meta API: ads_archive only returns commercial ads that
 * reached the EU (DSA) or are political/issue ads. US commercial ads — the bulk
 * of competitor research — are structurally excluded. ScrapeCreators reads the
 * public Ad Library *website*, which shows all commercial ads.
 *
 * normalizeAd() maps the ScrapeCreators shape onto the Meta-style contract the
 * Research panel already consumes (ad_creative_bodies, page_id, ad_snapshot_url,
 * etc.) so the UI did not have to change. New: creative_image_url /
 * creative_thumb_url / creative_video_url — the real ad creative, which the
 * official API never gave us.
 *
 * Note: fbcdn creative URLs are signed and expire (~days). Fine for live display;
 * a saved ad's creative will eventually 404 (its text + library link survive).
 */

import { scGet } from "./client";

/**
 * Best-effort creative URLs across image / video / carousel display formats.
 *
 * Two image urls, not one. `creative_image_url` is the full-resolution original —
 * what the detail modal shows and what a card dragged into chat hands the image
 * model. `creative_thumb_url` is Meta's own resized copy, for the panel's grid.
 * The originals routinely weigh 1-2 MB each, so a 26-ad page spent tens of
 * megabytes drawing 250px squares. Meta signs these urls, so we cannot ask the
 * CDN to resize one ourselves (any added param 403s) — taking the smaller url it
 * already gave us is the only lever.
 */
/**
 * Which of Meta's three creative formats this ad is.
 *
 * ⚠️ CAROUSEL IS DECIDED BY THE CARD COUNT, NOT BY A FLAG. Meta sends a carousel
 * as `cards[]` and a single image as `images[]`, but a plain link ad also
 * arrives with one entry in `cards`, so "has cards" is not the test — "has more
 * than one" is. Getting this wrong shows a brand running four single-image ads
 * as a carousel strategy, which is a wrong read of how they buy.
 */
function creativeFormat(s = {}) {
  if (s.videos?.length) return "video";
  if ((s.cards?.length || 0) > 1) return "carousel";
  return "image";
}

/**
 * The full destination, so a reader can open the page an ad actually sells on.
 *
 * ⚠️ THE DOMAIN ALONE IS NOT A LANDING PAGE. The card has always shown the bare
 * host, which is right for identifying an advertiser and useless for "show me
 * where this ad goes" — a link to the homepage of a brand whose ad points at one
 * product page answers a different question. Kept beside linkDomain rather than
 * replacing it: the footer still SHOWS the host, it just links to the page.
 *
 * Null when the ad only carried a bare domain, which is common on catalogue ads.
 */
export function linkUrl(s = {}) {
  const raw = String(s.link_url || s.cards?.[0]?.link_url || "").trim();
  if (!raw) return null;

  /**
   * ⚠️ REJECT A FOREIGN SCHEME, NEVER PREFIX ONE. The obvious shape is "add
   * https:// unless it already starts with http" — and that silently LAUNDERS a
   * hostile scheme instead of refusing it: "file:///etc/passwd" came back as
   * "https://file///etc/passwd", a live link to a host called `file`. Deciding
   * whether a scheme is present has to come before deciding to add one.
   */
  const scheme = raw.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
  if (scheme && scheme !== "http" && scheme !== "https") return null;

  try {
    const url = new URL(scheme ? raw : `https://${raw}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Where the ad sends people, for the card's footer. Meta shows the bare host. */
function linkDomain(s = {}) {
  const raw = s.link_url || s.caption || s.cards?.[0]?.link_url || null;
  if (!raw) return null;
  try {
    const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    return new URL(withScheme).hostname.replace(/^www\./i, "").toUpperCase();
  } catch {
    // `caption` is often already a bare domain rather than a url.
    return String(raw).replace(/^www\./i, "").split("/")[0].toUpperCase() || null;
  }
}

function extractCreative(snapshot = {}) {
  const video = snapshot.videos?.[0];
  if (video) {
    // A video's poster frame is already display-sized; there is no smaller one.
    const poster = video.video_preview_image_url || null;
    return {
      creative_image_url: poster,
      creative_thumb_url: poster,
      creative_video_url: video.video_sd_url || video.video_hd_url || null,
    };
  }
  const image = snapshot.images?.[0] || snapshot.cards?.[0];
  const original = image?.original_image_url || null;
  const resized = image?.resized_image_url || image?.image_url || null;
  return {
    creative_image_url: original || resized,
    creative_thumb_url: resized || original,
    creative_video_url: null,
  };
}

/**
 * Public profile links for the advertiser, so the card/modal platform glyphs can
 * deep-link to their pages. Facebook always resolves via the numeric page id;
 * Instagram needs the handle, which the snapshot carries on ads that ran there.
 */
function extractProfileLinks(s = {}, pageId = null) {
  const igHandle = s.instagram_actor_name || s.ig_username || null;
  return {
    page_url: s.page_profile_uri || (pageId ? `https://www.facebook.com/${pageId}` : null),
    instagram_url: igHandle
      ? `https://www.instagram.com/${String(igHandle).replace(/^@/, "")}/`
      : null,
  };
}

/** ScrapeCreators ad → the Meta-shaped object CompetitorAdCard / save flow expect. */
export function normalizeAd(raw) {
  const s = raw.snapshot || {};
  const startSec = raw.start_date;
  const pageId = raw.page_id || s.page_id || null;
  return {
    id: raw.ad_archive_id,
    page_id: pageId,
    page_name: raw.page_name || s.page_name || "Unknown brand",
    ad_creative_bodies: [s.body?.text].filter(Boolean),
    ad_creative_link_titles: [s.title].filter(Boolean),
    ad_creative_link_descriptions: [s.link_description].filter(Boolean),
    ad_delivery_start_time: startSec ? new Date(startSec * 1000).toISOString() : null,
    publisher_platforms: raw.publisher_platform || [],
    ad_snapshot_url: raw.url || `https://www.facebook.com/ads/library/?id=${raw.ad_archive_id}`,
    is_active: raw.is_active ?? null,
    // # of grouped ad variations — a public proxy for how hard the advertiser
    // is investing in this angle (Meta never exposes spend/impressions/CTR).
    variations: raw.collation_count || null,
    cta_text: s.cta_text || null,
    // Additive, and the signed-in Research panel gets them for free: which of
    // Meta's three formats this is, and the bare host it points at.
    media_type: creativeFormat(s),
    link_domain: linkDomain(s),
    link_url: linkUrl(s),
    ...extractProfileLinks(s, pageId),
    ...extractCreative(s),
  };
}

/**
 * Media buckets Meta will filter on. NONE (text-only) is useless for creative
 * research.
 *
 * ⚠️ IMAGE IS DELIBERATELY ABSENT. It looks like the obvious "statics only"
 * bucket and it is a black hole — measured 2026-08-10 on "ai advertising agent":
 *
 *   ALL             → 30 ads (296 total)
 *   IMAGE           →  0 ads  ← same query, same day
 *   IMAGE_AND_MEME  → 30 ads (101 total)
 *   VIDEO           → 30 ads (170 total)
 *
 * Meta's own Ad Library UI has no plain "Images" option either — its static
 * filter reads "Images and memes". IMAGE_AND_MEME is THE statics bucket. Sending
 * IMAGE returns an empty page that reads to the user as "no competitors exist".
 */
export const MEDIA_TYPES = ["ALL", "VIDEO", "MEME", "IMAGE_AND_MEME"];

/** Meta's "Active status" filter. The endpoint's own default is ACTIVE. */
export const AD_STATUSES = ["ACTIVE", "INACTIVE", "ALL"];

/**
 * Search the Ad Library by keyword. Returns { ads, cursor } — the cursor feeds
 * the next page for "find more" (verified non-overlapping across pages).
 *
 * DO NOT add sort_by=relevancy_monthly_grouped here. It looks like a free win
 * (on-topic ads go from ~20/28 to ~27/30) and it is a trap. Measured 2026-08-03
 * on "puppy pads", that mode returns a COMPLETELY DIFFERENT corpus — zero ad ids
 * overlap with the default — made of ads launched in the last day or two, and it
 * overwrites start_date/end_date with the grouping window (both come back as
 * today, so every ad reads "running 1d"). That destroys the run-length signal the
 * cards, the panel's sort control, and our honest "we can't see performance"
 * framing all depend on. It also skews the results to affiliate/UGC churn instead
 * of the established brands the owner is actually competing with.
 *
 * The default corpus is ~71-77% on-topic across keywords with real launch dates
 * going back years. Relevance is better spent on picking a sharper keyword (see
 * the COMPETITOR RESEARCH prompt rules) than on a sort that strips the dates.
 *
 * IMPORTANT: the cursor belongs to the WHOLE param set, not just the query.
 * Changing mediaType (or the keyword) invalidates it — start that search over
 * with cursor:null rather than paging an old cursor into a new result set.
 *
 * @param {Object} args
 * @param {string} args.query — competitor keyword (e.g. "cat litter")
 * @param {string} [args.country="US"]
 * @param {number} [args.limit=30]
 * @param {string|null} [args.cursor] — page cursor from a previous call
 * @param {string} [args.mediaType="ALL"] — one of MEDIA_TYPES
 * @param {boolean} [args.exactPhrase=false] — match the phrase verbatim. Sharper
 *   top results, but the highest chance of returning nothing. Opt-in only.
 * @param {"ACTIVE"|"INACTIVE"|"ALL"} [args.status="ACTIVE"] — Meta's own "Active
 *   status" filter. ⚠️ THE ENDPOINT DEFAULTS TO ACTIVE, so this only ever needs
 *   sending to ask for MORE than that. Probed 2026-09-01 on "protein powder":
 *   no param and ACTIVE both return 30 live ads, INACTIVE returns 30 with none
 *   live, ALL returns a mix (13 of 30 live). A stopped ad is not evidence of
 *   anything working — which is the premise of showing run length — so ACTIVE
 *   stays the default and asking for the rest is a deliberate choice.
 * @returns {Promise<{ ads: Object[], cursor: string|null }>}
 */
export async function searchAdLibrary({
  query,
  country = "US",
  limit = 30,
  cursor = null,
  mediaType = "ALL",
  exactPhrase = false,
  status = "ACTIVE",
}) {
  if (!query || typeof query !== "string") {
    throw new Error("query must be a non-empty string");
  }
  const media = MEDIA_TYPES.includes(mediaType) ? mediaType : "ALL";
  const state = AD_STATUSES.includes(status) ? status : "ACTIVE";
  const json = await scGet("/v1/facebook/adLibrary/search/ads", {
    query,
    country,
    cursor,
    search_type: exactPhrase ? "keyword_exact_phrase" : "keyword_unordered",
    ...(media !== "ALL" && { media_type: media }),
    ...(state !== "ACTIVE" && { status: state }),
  });
  const results = Array.isArray(json.searchResults) ? json.searchResults : [];
  return { ads: results.slice(0, limit).map(normalizeAd), cursor: json.cursor ?? null };
}

/**
 * Every ad ONE advertiser is running, rather than the few that matched a keyword.
 *
 * ⚠️ THIS IS A DIFFERENT QUESTION FROM searchAdLibrary AND IT IS THE RIGHT ONE
 * FOR COMPETITOR RESEARCH. A keyword search answers "who is advertising on this
 * phrase", and the handful of ads it returns per advertiser are the ones that
 * happened to contain those words — not that brand's best work, and not a
 * representative sample of how they buy. Measured on Rhykin Pet Co: the keyword
 * search surfaced 3 ads; their actual library holds 833.
 *
 * So the flow is find them by keyword, then read them by page. The mix that
 * comes back is their real one (15 video / 12 image / 3 carousel for Rhykin,
 * against a keyword sample that looked video-only).
 *
 * ⚠️ `results`, NOT `searchResults`. Same ad shape, different envelope key, and
 * reading the wrong one returns an empty array rather than an error.
 *
 * ⚠️ ACTIVE ONLY, BY DEFAULT. `searchResultsCount` counts everything the page
 * has ever run, so quoting it as "833 ads running" would be false — most are
 * long dead. An ad that stopped is also not evidence of anything working, which
 * is the entire premise of showing run length.
 *
 * ⚠️ `activeOnly` ALONE COULD NEVER REACH A DEAD AD, WHICH MADE IT LOOK BROKEN.
 * The endpoint takes its own `status` and defaults to ACTIVE, so the client-side
 * filter was choosing between "the active ads" and "the active ads". Asking for
 * a stopped ad means sending status=ALL — measured on Rhykin Pet Co: ACTIVE
 * returns 553 lifetime results, ALL returns 2576, and 20 of the first 30 under
 * ALL are is_active:false.
 *
 * @param {string} args.pageId — Meta page id, from a search result's page_id
 * @param {number} [args.limit=30]
 * @param {string|null} [args.cursor]
 * @param {boolean} [args.activeOnly=true] — drop stopped ads from the response
 * @param {"ACTIVE"|"INACTIVE"|"ALL"} [args.status] — what to ASK Meta for.
 *   Defaults to matching activeOnly, so existing callers are unchanged.
 * @param {string} [args.country="US"] — market to read. ⚠️ THIS ENDPOINT
 *   DEFAULTS TO EVERY COUNTRY AND THAT MADE THE NUMBERS LIE. Measured on
 *   Allbirds: 0 active ads in the US, 30 worldwide. Reading a rival's global
 *   library while the keyword search that found them was US-only reports a brand
 *   as a busy advertiser in a market it has left — and "they have stopped
 *   advertising here" is exactly the finding worth having.
 * @returns {Promise<{ads: Object[], cursor: string|null, totalEver: number|null}>}
 */
export async function fetchAdvertiserAds({
  pageId, limit = 30, cursor = null, activeOnly = true, status = null, country = "US",
}) {
  if (!pageId) throw new Error("pageId must be a non-empty string");
  const ask = status || (activeOnly ? "ACTIVE" : "ALL");
  const json = await scGet("/v1/facebook/adLibrary/company/ads", {
    pageId, cursor, status: ask, country,
  });
  const raw = Array.isArray(json.results) ? json.results : [];
  // ⚠️ THE CLIENT FILTER STAYS EVEN WHEN WE ASKED FOR ACTIVE. It looks redundant
  // — status=ACTIVE does return only live ads today — and it is the cheap half
  // of a guarantee the callers depend on: "ads" never contains a stopped ad
  // unless the caller asked for one. Making it conditional would rest that
  // guarantee entirely on a third party's filter staying correct.
  const kept = activeOnly ? raw.filter((a) => a.is_active !== false) : raw;
  return {
    ads: kept.slice(0, limit).map(normalizeAd),
    cursor: json.cursor ?? null,
    totalEver: Number.isFinite(json.searchResultsCount) ? json.searchResultsCount : null,
  };
}

/**
 * Find an advertiser by the name a person would type.
 *
 * ⚠️ THIS IS THE ONLY WAY TO RESEARCH A NAMED BRAND, and without it "show me
 * Athletic Greens ads" could only be run as a keyword search — which matches the
 * words against ad COPY, so it returns whoever mentions the phrase rather than
 * the brand itself.
 *
 * ⚠️ IT IS A FUZZY MATCH AND THE FIRST RESULT IS REGULARLY WRONG. Measured live:
 * "Bloom" returns Asharq Bloomberg, then Bloomberg, then Mike Bloomberg before
 * anything called Bloom; "Allbirds" returns the real page (267k likes) alongside
 * "Allbirds Nordic" (32 likes), "Allbirds New Zealand", and an unrelated
 * "Allbirds" filed under Business Supply Service. So the caller must let a human
 * choose, and `likes`, `category` and the Instagram following are what make that
 * choice possible — a page with 32 followers is not the brand anyone meant.
 *
 * One credit per call regardless of how many results come back.
 *
 * @param {string} args.query — the brand name as the owner typed it
 * @param {number} [args.limit=8]
 * @returns {Promise<Object[]>} candidates, best-known first
 */
export async function searchCompanies({ query, limit = 8 }) {
  if (!query || typeof query !== "string") {
    throw new Error("query must be a non-empty string");
  }
  const json = await scGet("/v1/facebook/adLibrary/search/companies", { query });
  const results = Array.isArray(json.searchResults) ? json.searchResults : [];
  return results
    // A deleted page can run no ads, so offering one is offering a dead end.
    .filter((r) => r?.page_id && !r.page_is_deleted)
    .slice(0, limit)
    .map((r) => ({
      page_id: String(r.page_id),
      page_name: r.name || "Unknown brand",
      category: r.category || null,
      likes: Number.isFinite(r.likes) ? r.likes : null,
      verified: r.verification === "BLUE_VERIFIED",
      image_url: r.image_uri || null,
      instagram_handle: r.ig_username || null,
      instagram_followers: Number.isFinite(r.ig_followers) ? r.ig_followers : null,
      page_alias: r.page_alias || null,
    }));
}
