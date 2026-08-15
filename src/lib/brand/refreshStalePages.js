/**
 * Re-fetch the advertiser's own pages when the copy of them we hold has gone
 * stale, so ad copy is grounded in the site as it is TODAY.
 *
 * ⚠️ WHY THIS EXISTS. `branding.scraped_pages` was written once, at brand-kit
 * import, and never again. No TTL, no refresh, no staleness signal — the
 * snapshot simply aged. Everything the copywriter treats as the advertiser's own
 * words (voice anchors, via extractScrapedExcerpts) came from that frozen copy,
 * so an advertiser who changed their offer got ads selling the old one, with no
 * warning and nothing in the UI to suggest the number was months old.
 *
 * Live on 2026-08-15, on Blot's own account. The signup grant was raised from
 * 1,000 to 3,000 credits on 2026-08-09 and the site was updated. The brand kit
 * had been imported on 2026-08-10 — one day AFTER the change, so a naive reading
 * says it should have been correct. It was not, because the deploy landed later,
 * and nothing ever looked again. Five days on, three ads went to an image model
 * carrying "1,000 credits. No card." The owner had stated the real number, 3,000,
 * in that same conversation, and a live scrape that same turn had also read 3,000
 * — but tool results do not survive the turn, and the creative pipeline reads the
 * DB. Of the three sources present in one session, generation used the only stale
 * one.
 *
 * DESIGN NOTES, each one a failure this has to survive:
 *   - Refreshing is BEST-EFFORT. A campaign build must never fail because a
 *     marketing site was down, so every path here resolves; nothing throws.
 *   - An empty result never overwrites good cached text. A page that 404s or
 *     returns nothing leaves its previous markdown in place — stale copy beats
 *     no copy, and silently blanking an anchor is worse than an old one.
 *   - Only URLs we ALREADY have are re-fetched. This is a refresh, not a crawl:
 *     it never discovers new pages, so it cannot grow unboundedly or wander onto
 *     a site the user never imported.
 *   - It is bounded in both pages and time, because it sits on the critical path
 *     of a build that has a hard platform ceiling.
 */

import { scrapeMultiplePages } from "@/services/scraping/firecrawl";

/**
 * How old a snapshot may be before a build re-fetches it.
 *
 * Seven days is chosen against what actually changes: an advertiser edits an
 * offer, a price or a headline in the ordinary course of business, and a week is
 * short enough that a change made on purpose reaches the next campaign, while
 * long enough that someone iterating on campaigns all afternoon pays for one
 * scrape rather than one per build.
 */
export const PAGES_STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/** Never re-fetch more than this in one refresh, whatever the row holds. */
const MAX_PAGES = 5;

/** Bound on the whole refresh, so a hanging site cannot eat the build's budget. */
const REFRESH_TIMEOUT_MS = 45_000;

/** Distinguishes "the clock ran out" from "the scrape came back empty". */
const TIMED_OUT = Symbol("brand_pages_refresh_timeout");

/**
 * When was this set of pages last fetched? Null when nothing carries a timestamp.
 *
 * Reads the NEWEST timestamp in the set: the pages are written together, but a
 * partial refresh can leave a mix, and the set is only as stale as its freshest
 * member is old.
 *
 * @param {Array<{fetched_at?: string}>} pages
 * @returns {number|null} epoch ms, or null if unknown
 */
export function newestFetchedAt(pages) {
  const times = (Array.isArray(pages) ? pages : [])
    .map((p) => Date.parse(p?.fetched_at || ""))
    .filter((t) => Number.isFinite(t));
  return times.length ? Math.max(...times) : null;
}

/**
 * Is this set of pages old enough to re-fetch?
 *
 * ⚠️ UNKNOWN COUNTS AS STALE. A row written before `fetched_at` existed has no
 * age we can read, and treating "no timestamp" as fresh would pin exactly the
 * oldest rows in the system to their original snapshot forever. Refreshing once
 * gives it a timestamp and it ages normally from then on.
 *
 * @param {Array} pages
 * @param {number} [now] — epoch ms, injectable for tests
 * @returns {boolean}
 */
export function pagesAreStale(pages, now = Date.now()) {
  if (!Array.isArray(pages) || pages.length === 0) return false; // nothing to refresh
  const newest = newestFetchedAt(pages);
  if (newest === null) return true;
  return now - newest >= PAGES_STALE_AFTER_MS;
}

/**
 * Merge freshly scraped markdown over the cached pages, positionally.
 *
 * Keeps the cached entry whenever the re-fetch produced nothing usable, so a
 * failed or empty page degrades to what we already had instead of to a blank.
 * Exported for tests — this is where "an empty result never wins" is enforced.
 *
 * @param {Array<{url, markdown, fetched_at}>} cached
 * @param {Array<{markdown?: string, success?: boolean}>} results — same order as `cached`
 * @param {string} fetchedAt — ISO timestamp for the pages that did refresh
 * @returns {{pages: Array, refreshed: number}}
 */
export function mergeRefreshedPages(cached, results, fetchedAt) {
  let refreshed = 0;
  const pages = cached.map((page, i) => {
    const next = results?.[i];
    const markdown = typeof next?.markdown === "string" ? next.markdown.trim() : "";
    if (next?.success !== false && markdown) {
      refreshed += 1;
      return { ...page, markdown: next.markdown, fetched_at: fetchedAt };
    }
    return page;
  });
  return { pages, refreshed };
}

/**
 * Re-fetch this user's brand pages if the stored copy has aged past the TTL.
 *
 * Writes straight back to `branding.scraped_pages` rather than returning the
 * pages, because the caller's next move is `buildBrandKit`, which reads the row.
 * One source of truth, and a refresh benefits every later reader in the request
 * rather than only the one that asked.
 *
 * @param {Object} args
 * @param {Object} args.supabase — authenticated client
 * @param {string} args.userId
 * @param {number} [args.now] — epoch ms, injectable for tests
 * @returns {Promise<{refreshed: boolean, reason: string, pages?: number}>}
 */
export async function refreshStaleBrandPages({ supabase, userId, now = Date.now() }) {
  try {
    if (!supabase || !userId) return { refreshed: false, reason: "missing_args" };

    // Resolve the profile the SAME way buildBrandKit does. A user can hold more
    // than one business_profiles row, and refreshing a different one than the
    // build reads would be an expensive no-op that looks like it worked.
    const { data: profile } = await supabase
      .from("business_profiles")
      .select("id")
      .eq("user_id", userId)
      .order("last_scraped_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    if (!profile?.id) return { refreshed: false, reason: "no_business_profile" };

    const { data: branding } = await supabase
      .from("branding")
      .select("id, scraped_pages")
      .eq("business_id", profile.id)
      .maybeSingle();

    const cached = Array.isArray(branding?.scraped_pages) ? branding.scraped_pages : [];
    if (!branding?.id || cached.length === 0) {
      // Nothing imported yet. A first import is the user's own action, with its
      // own progress UI — not something to start silently inside a build.
      return { refreshed: false, reason: "no_pages" };
    }

    if (!pagesAreStale(cached, now)) return { refreshed: false, reason: "fresh" };

    const targets = cached.slice(0, MAX_PAGES);
    const urls = targets.map((p) => p?.url).filter(Boolean);
    if (urls.length !== targets.length) {
      // A page with no URL cannot be re-fetched, and a positional merge would
      // then line results up against the wrong entries. Bail rather than
      // scramble the set.
      return { refreshed: false, reason: "pages_missing_urls" };
    }

    // ⚠️ THE SCRAPE'S FAILURE IS HANDLED HERE, not by the outer catch, and the
    // timer is always cleared. Letting a rejection race means an unhandled
    // rejection escapes even though the value is never used, and an uncleared
    // 45s timer keeps a serverless instance awake long after the build is done —
    // both of which this function's "costs the build nothing" contract rules out.
    let timer = null;
    const results = await Promise.race([
      scrapeMultiplePages(urls, { includeImages: false }).catch((err) => {
        console.warn("[BrandPages] Scrape failed:", err?.message);
        return null;
      }),
      new Promise((resolve) => { timer = setTimeout(() => resolve(TIMED_OUT), REFRESH_TIMEOUT_MS); }),
    ]);
    clearTimeout(timer);
    if (results === TIMED_OUT) return { refreshed: false, reason: "timeout" };
    if (!results) return { refreshed: false, reason: "scrape_failed" };

    const fetchedAt = new Date(now).toISOString();
    const { pages, refreshed } = mergeRefreshedPages(targets, results, fetchedAt);
    if (refreshed === 0) return { refreshed: false, reason: "all_pages_failed" };

    // Anything beyond MAX_PAGES keeps its old copy rather than being dropped.
    const merged = [...pages, ...cached.slice(MAX_PAGES)];

    const { error } = await supabase
      .from("branding")
      .update({ scraped_pages: merged })
      .eq("id", branding.id);
    if (error) return { refreshed: false, reason: "write_failed" };

    // Keep the profile's own marker in step. buildBrandKit orders on it, so
    // letting the two drift would eventually point the build at a different row
    // than the one just refreshed.
    await supabase
      .from("business_profiles")
      .update({ last_scraped_at: fetchedAt })
      .eq("id", profile.id);

    console.log(`[BrandPages] Refreshed ${refreshed}/${urls.length} stale pages for user ${userId}`);
    return { refreshed: true, reason: "refreshed", pages: refreshed };
  } catch (err) {
    // Best-effort by contract: a build must never fail because a marketing site
    // was down. Logged rather than surfaced — the ads still generate from the
    // copy we already hold.
    console.error("[BrandPages] Refresh failed:", err?.message);
    return { refreshed: false, reason: "error" };
  }
}
