/**
 * When a landing-page read from a previous build can stand in for a fresh one.
 *
 * The pre-launch check runs on EVERY campaign build, and most owners point campaign after
 * campaign at the same handful of pages. Re-reading an unchanged page costs two paid scrapes and
 * a vision call to reprint an answer Blot already has.
 *
 * The danger is the opposite of the cost: a reused answer that is WRONG is worse than the money
 * saved, because "your page checks out" about a page that no longer does is exactly the failure
 * this check exists to prevent. So the guards are deliberately pessimistic — three of them, each
 * closing a hole the others can't:
 *
 *   1. CLEAN ONLY. A read that found something is never reused. If Blot told the owner to fix
 *      something, they may have fixed it, and repeating a stale recommendation reads as Blot not
 *      paying attention. It also means the fix gets confirmed on the next build, which is the
 *      moment worth having.
 *   2. THE TEXT MUST MATCH. A content hash catches every copy, price, and offer edit.
 *   3. A CEILING ON AGE. Because the hash CANNOT catch a layout-only edit — moving the price above
 *      the fold, or a cookie modal that covers the hero, leaves the text byte-identical — a match
 *      is proof the words are the same, never proof the page is. The ceiling bounds how long a
 *      layout change can hide behind an unchanged hash.
 *
 * And the honest part, which lives on the card rather than here: when a check is reused, the owner
 * is told the date it was made. Blot does not claim to have just looked at something it didn't.
 */

// Long enough that a week of building against one product page is free, short enough that a page
// quietly restyled outside Blot gets looked at again before much money runs through it.
export const REUSE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * @param {Object|null} prior     a `destination_check` record from an earlier plan
 * @param {Object} params
 * @param {string} params.url            the destination this build is about to use
 * @param {string|null} params.contentHash  hash of the page's text as it reads RIGHT NOW
 * @param {number} [params.now]
 * @returns {boolean} true when `prior` can be reused verbatim instead of re-reading the page
 */
export function canReuseDestinationCheck(prior, { url, contentHash, now = Date.now() }) {
  if (!prior || !url || !contentHash) return false;
  // Guard 1 — only a page that checked out. Anything else gets a fresh look.
  if (prior.status !== "clean") return false;
  // A 'clean' record that somehow carries findings is self-contradictory; don't trust it.
  if (prior.findings?.length) return false;
  // Guard 2 — same page, same words. No stored hash means the record predates hashing, so there
  // is nothing to compare and no basis for reuse.
  if (!prior.content_hash || prior.content_hash !== contentHash) return false;
  if (destinationKey(prior.url) !== destinationKey(url)) return false;
  // Guard 3 — and not too long ago.
  const at = Date.parse(prior.checked_at || "");
  if (!Number.isFinite(at)) return false;
  return now - at >= 0 && now - at < REUSE_MAX_AGE_MS;
}

// Same normalization the analyzer dedupes destinations with: a trailing slash or host casing is
// the same page, a different query string is not (?variant= genuinely changes what's sold).
function destinationKey(url) {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch {
    return String(url || "");
  }
}
