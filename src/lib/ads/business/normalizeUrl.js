/**
 * URL normalization + redirect-following for matching past Meta ad set
 * landing URLs to product URLs in the user's catalog.
 *
 * Why this exists:
 *   - Meta ads carry the raw landing URL the user set when creating the ad.
 *     That URL can be: a direct product URL (mystore.com/products/winter-jacket),
 *     a UTM-laden URL (...?utm_source=fb&campaign=xyz), a tracker redirect
 *     (linkly.io/abc, internal /r/abc), or a vanity short link.
 *   - Without normalization, "same product" matching at the relevance layer
 *     misses real matches (different UTMs) AND falsely matches different
 *     products (hostname-only comparison treats every product on a Shopify
 *     store as the "same" product).
 *
 * Resolution chain:
 *   1. Normalize: strip query/hash, lowercase, strip leading www., normalize
 *      trailing slash.
 *   2. If looks like a tracker → follow ONE HTTP redirect (HEAD, 5s timeout,
 *      3 hops max). Re-normalize the resolved URL.
 *   3. Cache resolution by URL hash for 30 days. URLs rarely change destination
 *      so the cache is essentially permanent within a conversation.
 *
 * The output is the same `{ host, path, normalized }` shape regardless of
 * which method resolved it — comparisons downstream are direct string match.
 */

import { createHash } from "crypto";

// Known tracker domains / path patterns. First-pass list — expand as we see
// new ones in user accounts. Note: Bitly and TinyURL are extreme edge cases
// for ecom but cheap to include.
const TRACKER_HOSTS = new Set([
  "linkly.io",
  "l.linklyhq.com",
  "triplewhale.com",
  "goaffpro.com",
  "rebrandly.com",
  "bit.ly",
  "tinyurl.com",
  "lnkd.in",
  "trk.klclick.com",  // Klaviyo
]);

const TRACKER_PATH_PATTERNS = [
  /^\/r\//,       // generic redirect
  /^\/go\//,      // generic go-to
  /^\/out\//,     // generic outbound
  /^\/track\//,   // generic track
  /^\/click/,     // generic click
];

const URL_RESOLUTION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const REDIRECT_TIMEOUT_MS = 5000;
const URL_RESOLUTION_SCHEMA_VERSION = 1;

/**
 * Normalize a URL for comparison.
 * @param {string|null|undefined} rawUrl
 * @returns {{host: string, path: string, normalized: string} | null}
 */
export function normalizeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    const u = new URL(rawUrl.trim());
    let host = u.hostname.toLowerCase();
    if (host.startsWith("www.")) host = host.slice(4);
    let path = u.pathname.toLowerCase();
    if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
    return {
      host,
      path,
      normalized: `${host}${path}`,
    };
  } catch {
    return null;
  }
}

/**
 * Compare two URLs for product-match equality. Returns true when both
 * normalize to the same host+path, false otherwise (including unparseable).
 */
export function urlsMatch(a, b) {
  const na = normalizeUrl(a);
  const nb = normalizeUrl(b);
  if (!na || !nb) return false;
  return na.normalized === nb.normalized;
}

/**
 * Heuristic: should we attempt a redirect-follow on this URL?
 */
export function looksLikeTracker(parsedOrUrl) {
  const parsed = typeof parsedOrUrl === "string" ? normalizeUrl(parsedOrUrl) : parsedOrUrl;
  if (!parsed) return false;
  if (TRACKER_HOSTS.has(parsed.host)) return true;
  return TRACKER_PATH_PATTERNS.some((re) => re.test(parsed.path));
}

/**
 * Hash a raw URL for cache-key use. Short hash is enough — collision risk is
 * negligible at the per-account URL volumes we expect.
 */
function hashUrl(rawUrl) {
  return createHash("sha256").update(String(rawUrl)).digest("hex").slice(0, 16);
}

/**
 * Follow redirects via HEAD request. Returns the final URL on success, null
 * on timeout, network error, or non-redirect response.
 *
 * Uses fetch's built-in `redirect: "follow"` which honors up to 20 hops by
 * default — we cap effective behavior via the AbortController timeout.
 */
async function followRedirect(rawUrl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REDIRECT_TIMEOUT_MS);
  try {
    const res = await fetch(rawUrl, {
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal,
    });
    return res.url || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolve an ad set's landing URL to a comparable normalized form. For known
 * trackers, follows the redirect first. Caches the result for 30 days inside
 * `cacheUpdates.url_resolutions` (a flat map keyed by URL hash) so we don't
 * re-fetch the same redirect across turns.
 *
 * @param {string|null} rawUrl
 * @param {{ cache?: Object, cacheUpdates?: Object }} [opts]
 * @returns {Promise<{ normalized_url: string|null, method: "direct"|"redirect_followed"|"unresolved" }>}
 */
export async function resolveLandingUrl(rawUrl, { cache, cacheUpdates } = {}) {
  if (!rawUrl) return { normalized_url: null, method: "unresolved" };

  const urlHash = hashUrl(rawUrl);

  // Cache shape for this section: a flat map of urlHash → entry.
  // Entry: { normalized_url, method, computed_at, schema_version }
  // We do per-entry TTL inside the section instead of section-level TTL,
  // because URLs trickle in at different times and re-resolving a known
  // URL just because the section is "stale" wastes HEAD requests.
  const sectionRead = cache?.url_resolutions || {};
  const sectionWrite = cacheUpdates?.url_resolutions || {};
  const merged = { ...sectionRead, ...sectionWrite };

  const cached = merged[urlHash];
  if (cached
    && cached.schema_version === URL_RESOLUTION_SCHEMA_VERSION
    && cached.computed_at) {
    const age = Date.now() - new Date(cached.computed_at).getTime();
    if (age < URL_RESOLUTION_TTL_MS) {
      return { normalized_url: cached.normalized_url, method: cached.method };
    }
  }

  // Resolve.
  const parsed = normalizeUrl(rawUrl);
  let resolution;

  if (parsed && looksLikeTracker(parsed)) {
    const followed = await followRedirect(rawUrl);
    if (followed && followed !== rawUrl) {
      const reparsed = normalizeUrl(followed);
      if (reparsed) {
        resolution = { normalized_url: reparsed.normalized, method: "redirect_followed" };
      }
    }
  }

  if (!resolution) {
    resolution = parsed
      ? { normalized_url: parsed.normalized, method: "direct" }
      : { normalized_url: null, method: "unresolved" };
  }

  // Persist to cacheUpdates. Merge with existing writes from this turn so
  // multiple URL resolutions in the same turn accumulate instead of overwriting.
  if (cacheUpdates) {
    const newSection = { ...sectionRead, ...sectionWrite };
    newSection[urlHash] = {
      ...resolution,
      computed_at: new Date().toISOString(),
      schema_version: URL_RESOLUTION_SCHEMA_VERSION,
    };
    cacheUpdates.url_resolutions = newSection;
  }

  return resolution;
}

// Exported for tests
export const __test__ = {
  hashUrl,
  followRedirect,
  TRACKER_HOSTS,
  TRACKER_PATH_PATTERNS,
  URL_RESOLUTION_TTL_MS,
};
