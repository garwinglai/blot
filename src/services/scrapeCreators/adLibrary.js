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
 * creative_video_url — the real ad creative, which the official API never gave us.
 *
 * Note: fbcdn creative URLs are signed and expire (~days). Fine for live display;
 * a saved ad's creative will eventually 404 (its text + library link survive).
 */

import { scGet } from "./client";

/** Best-effort creative URLs across image / video / carousel display formats. */
function extractCreative(snapshot = {}) {
  const video = snapshot.videos?.[0];
  if (video) {
    return {
      creative_image_url: video.video_preview_image_url || null,
      creative_video_url: video.video_sd_url || video.video_hd_url || null,
    };
  }
  const image = snapshot.images?.[0] || snapshot.cards?.[0];
  const creative_image_url =
    image?.original_image_url || image?.resized_image_url || image?.image_url || null;
  return { creative_image_url, creative_video_url: null };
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
    ...extractProfileLinks(s, pageId),
    ...extractCreative(s),
  };
}

/**
 * Search the Ad Library by keyword. Returns { ads, cursor } — the cursor feeds
 * the next page for "find more" (verified non-overlapping across pages).
 * @param {Object} args
 * @param {string} args.query — competitor keyword (e.g. "cat litter")
 * @param {string} [args.country="US"]
 * @param {number} [args.limit=30]
 * @param {string|null} [args.cursor] — page cursor from a previous call
 * @returns {Promise<{ ads: Object[], cursor: string|null }>}
 */
export async function searchAdLibrary({ query, country = "US", limit = 30, cursor = null }) {
  if (!query || typeof query !== "string") {
    throw new Error("query must be a non-empty string");
  }
  const json = await scGet("/v1/facebook/adLibrary/search/ads", { query, country, cursor });
  const results = Array.isArray(json.searchResults) ? json.searchResults : [];
  return { ads: results.slice(0, limit).map(normalizeAd), cursor: json.cursor ?? null };
}
