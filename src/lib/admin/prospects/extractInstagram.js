/**
 * The free Instagram handle, where the Ad Library actually carries one.
 *
 * ⚠️ THE AD SEARCH RESPONSE HAS NO INSTAGRAM FIELD. Probed 2026-09-02 on a full
 * page of results: `instagram_actor_name` and `ig_username` do not exist in this
 * shape at all, even though all 28 ads had run on Instagram. Anything that reads
 * those keys here gets undefined forever. The only Instagram that reaches us is
 * incidental — a url that happens to point at instagram.com:
 *
 *   page_profile_uri — the advertiser is Instagram-native, so their "page" IS an
 *                      Instagram profile (arrives as instagram.com/_u/<handle>)
 *   link_url         — the ad's destination happens to be an Instagram profile
 *
 * ⚠️ COVERAGE IS 4% AND IT IS NOT ALWAYS THE BUSINESS. Measured across 6
 * keywords / 113 unique advertisers: 5 had a free handle, and 2 of the 4 that
 * could be checked pointed somewhere else — Whatnot resolved to `lisamarienap`
 * (a creator running branded content) and Willis Cosmetic Surgery to
 * `drzachwillis` (the surgeon's personal account, not the practice).
 *
 * So this is a LEAD, not a verified handle, and callers must record the source
 * so the UI can say which is which. resolveInstagram (the paid companies
 * lookup, 8/10 coverage) is what produces a trustworthy one.
 *
 * ⚠️ DO NOT GUESS THE HANDLE FROM THE FACEBOOK ALIAS. It is the obvious free
 * win and it is wrong 9 times out of 10 — measured: cerave -> `ceraveusa`,
 * solawave -> `solawaveco`, whatnot -> `lisamarienap`. Every failure produces a
 * plausible link to a real but wrong account, which is worse than a blank cell
 * because nobody double-checks a link that looks right.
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
