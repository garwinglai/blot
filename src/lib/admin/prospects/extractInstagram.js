/**
 * The free Instagram handle, where the Ad Library actually carries one.
 *
 * ⚠️ The ad search response has no Instagram field. `instagram_actor_name` and
 * `ig_username` do not exist in this shape, even for ads that ran on Instagram.
 * The only Instagram that reaches us is incidental, a url that happens to point
 * at instagram.com:
 *
 *   page_profile_uri — the advertiser is Instagram-native, so their "page" IS an
 *                      Instagram profile (arrives as instagram.com/_u/<handle>)
 *   link_url         — the ad's destination happens to be an Instagram profile
 *
 * ⚠️ Coverage is low and the handle is not always the business. It can be a
 * creator running branded content, or a founder's personal account.
 *
 * So this is a lead, not a verified handle, and callers must record the source
 * so the UI can say which is which. resolveInstagram (the paid companies
 * lookup) is what produces a trustworthy one.
 *
 * ⚠️ Do not guess the handle from the Facebook alias. It is usually wrong
 * (cerave -> `ceraveusa`), and a plausible link to a real but wrong account is
 * worse than a blank cell because nobody double-checks a link that looks right.
 */

/** Reserved Instagram paths a regex would otherwise hand back as a handle. */
const NOT_HANDLES = new Set(["p", "reel", "reels", "stories", "explore", "tv", "accounts", "_u"]);

/**
 * @param {Object} snapshot — a ScrapeCreators ad `snapshot`
 * @returns {string|null} bare handle ("qureskincare"), never a URL
 */
export function extractInstagramHandle(snapshot = {}) {
  for (const raw of [snapshot.page_profile_uri, snapshot.link_url, snapshot.caption]) {
    if (!raw || typeof raw !== "string") continue;
    // `_u/` is Instagram's own deep-link prefix and is skipped, not captured.
    const m = raw.match(/instagram\.com\/(?:_u\/)?@?([A-Za-z0-9._]+)/i);
    const handle = m?.[1];
    if (!handle || NOT_HANDLES.has(handle.toLowerCase())) continue;
    // Instagram handles are <=30 chars; anything longer is a mis-parse.
    if (handle.length > 30) continue;
    return handle.toLowerCase();
  }
  return null;
}
