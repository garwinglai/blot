/**
 * A shared, durable cache in front of the Ad Library's FIRST page.
 *
 * ⚠️ THE PROVIDER CALL IS THE WHOLE WAIT. A keyword search measured ~7s live
 * (2026-09-01); everything else in the open — auth, our own DB, the render — is
 * tens of milliseconds. So the only way this panel gets fast is by not making
 * that call, which makes the hit rate of this file the entire optimisation.
 *
 * ⚠️ IT WAS AN IN-PROCESS Map AND THAT WAS BARELY A CACHE. One Map per serverless
 * instance means the hit rate is however often two opens land on the same warm
 * lambda — near zero across users, and near zero for one user after a few idle
 * minutes. `unstable_cache` is backed by Vercel's Data Cache, which is shared
 * across every instance and region, so the first open of a term in six hours pays
 * 7s and every open after it is a cache read. Built into Next, no new dependency.
 *
 * ⚠️ AN AD LIBRARY SEARCH IS THE SAME SEARCH FOR EVERYONE, which is the whole
 * reason this is safe to share. "real estate" / US / ALL / ACTIVE is one public
 * result set; there is no per-user data in the key or the value, so a hit cannot
 * leak one owner's work to another. Never put a user id in the key — that makes
 * it per-owner and gives up all of the saving.
 *
 * ⚠️ FIRST PAGES ONLY. A cursor is a position in a live result set; serving a
 * stale one appends ads that overlap or skip. Load more must always be a real
 * call, so the route only reaches for this when there is no cursor.
 */

import { unstable_cache } from "next/cache";

/** Long enough that a day's opens are one call; short enough to stay current. */
const TTL_SECONDS = 6 * 60 * 60;

/**
 * Wrap a page fetch so identical parameters share one cached result.
 *
 * ⚠️ THE PARAMETERS ARE IN THE KEY PARTS, NOT JUST THE CLOSURE. `unstable_cache`
 * keys on the array it is given plus the function source — a closed-over query
 * that never reaches the key means every search reads back the first one ever
 * cached, which looks exactly like the provider returning the wrong ads.
 *
 * @param {{query: string, country: string, mediaType: string, status: string}} params
 * @param {() => Promise<{ads: Object[], cursor: string|null}>} fetchPage
 */
export function cachedFirstPage(params, fetchPage) {
  const key = [
    String(params.query).toLowerCase().trim(),
    params.country,
    params.mediaType,
    params.status,
  ];
  return unstable_cache(fetchPage, ["ad-library-page", ...key], {
    revalidate: TTL_SECONDS,
    tags: ["ad-library"],
  })();
}
