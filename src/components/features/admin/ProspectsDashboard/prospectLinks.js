/**
 * The two outbound links each row carries.
 *
 * Both open in a new tab: this is a worklist you scan top to bottom, and a
 * same-tab navigation would lose your place in a thousand rows every click.
 */

/**
 * Their Ad Library page, filtered to this advertiser.
 *
 * ⚠️ BY page_id, NOT BY NAME. `q=<name>` searches ad COPY, so it returns whoever
 * mentions the words — searching "Bloom" lands on Bloomberg. view_all_page_id
 * addresses the exact page the sweep found, so what opens is always the business
 * in the row.
 */
export function adLibraryUrl(pageId) {
  const p = new URLSearchParams({
    active_status: "active",
    ad_type: "all",
    country: "US",
    view_all_page_id: String(pageId),
    search_type: "page",
    media_type: "all",
  });
  return `https://www.facebook.com/ads/library/?${p}`;
}

/** Their Instagram profile, when we hold a real handle. */
export function instagramUrl(handle) {
  return `https://www.instagram.com/${handle}/`;
}

/**
 * Fallback when we have no handle: Instagram's own search, pre-filled.
 *
 * ⚠️ A SEARCH, NOT A GUESSED PROFILE. Deriving the handle from the Facebook
 * alias was measured wrong 9 times in 10 (cerave -> "ceraveusa", whatnot ->
 * "lisamarienap") and every failure is a live link to a real but wrong account.
 * One extra click beats messaging a stranger.
 */
export function instagramSearchUrl(name) {
  return `https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(name)}`;
}

/** Is this a handle we can actually link to? "" means "looked, found none". */
export function hasHandle(row) {
  return Boolean(row.instagram_handle);
}

/** Their TikTok profile. Handles are stored bare, the @ is added here. */
export function tiktokUrl(handle) {
  return `https://www.tiktok.com/@${handle}`;
}

/**
 * Their LinkedIn profile.
 *
 * ⚠️ THE SLUG CARRIES ITS KIND ("company/acme" or "in/dr-zach-willis") and is
 * pasted in whole. A firm and a solo practitioner sit on different url shapes,
 * so rebuilding this from the slug alone would 404 half the links.
 */
export function linkedinUrl(slug) {
  return `https://www.linkedin.com/${slug}`;
}

/** Search fallbacks: a pre-filled query, never a guessed profile. */
export function tiktokSearchUrl(name) {
  return `https://www.tiktok.com/search/user?q=${encodeURIComponent(name)}`;
}
export function linkedinSearchUrl(name) {
  return `https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(name)}`;
}
