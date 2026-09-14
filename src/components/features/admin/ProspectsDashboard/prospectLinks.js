/**
 * The two outbound links each row carries.
 *
 * Both open in a new tab: this is a worklist you scan top to bottom, and a
 * same-tab navigation would lose your place in a thousand rows every click.
 */

/**
 * Their Ad Library page, filtered to this advertiser.
 *
 * ⚠️ Address by page_id, not name. `q=<name>` searches ad copy and returns
 * whoever mentions the words.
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
 * ⚠️ A search, not a guessed profile. Handles derived from the Facebook alias
 * are usually wrong and link to a real but unrelated account.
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
 * ⚠️ The slug carries its kind ("company/acme" or "in/jane-doe") and is used
 * whole. Companies and people have different URL shapes.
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
