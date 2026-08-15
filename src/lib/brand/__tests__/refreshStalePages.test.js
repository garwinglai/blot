import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  newestFetchedAt,
  pagesAreStale,
  mergeRefreshedPages,
  refreshStaleBrandPages,
  PAGES_STALE_AFTER_MS,
} from "../refreshStalePages";

const scrapeMultiplePages = vi.hoisted(() => vi.fn());
vi.mock("@/services/scraping/firecrawl", () => ({ scrapeMultiplePages }));

const NOW = Date.parse("2026-08-15T01:47:00.000Z");
const iso = (ms) => new Date(ms).toISOString();

const page = (url, markdown, fetchedMs) => ({
  url,
  markdown,
  fetched_at: fetchedMs === undefined ? iso(NOW) : iso(fetchedMs),
});

describe("newestFetchedAt", () => {
  it("returns the newest timestamp in the set", () => {
    const pages = [page("a", "x", NOW - 5000), page("b", "y", NOW - 1000)];
    expect(newestFetchedAt(pages)).toBe(NOW - 1000);
  });

  it("ignores entries with no or unparseable timestamp", () => {
    const pages = [{ url: "a" }, { url: "b", fetched_at: "nonsense" }, page("c", "y", NOW)];
    expect(newestFetchedAt(pages)).toBe(NOW);
  });

  it("returns null when nothing carries a timestamp", () => {
    expect(newestFetchedAt([{ url: "a" }, { url: "b" }])).toBeNull();
    expect(newestFetchedAt([])).toBeNull();
    expect(newestFetchedAt(null)).toBeNull();
  });
});

describe("pagesAreStale", () => {
  it("is false for a snapshot inside the TTL", () => {
    expect(pagesAreStale([page("a", "x", NOW - 1000)], NOW)).toBe(false);
  });

  it("is true once the TTL has elapsed", () => {
    expect(pagesAreStale([page("a", "x", NOW - PAGES_STALE_AFTER_MS - 1)], NOW)).toBe(true);
  });

  it("is true at exactly the TTL boundary", () => {
    expect(pagesAreStale([page("a", "x", NOW - PAGES_STALE_AFTER_MS)], NOW)).toBe(true);
  });

  it("treats an untimestamped legacy row as stale so it can self-heal", () => {
    expect(pagesAreStale([{ url: "a", markdown: "x" }], NOW)).toBe(true);
  });

  it("is false when there are no pages at all — nothing to refresh", () => {
    expect(pagesAreStale([], NOW)).toBe(false);
    expect(pagesAreStale(null, NOW)).toBe(false);
  });

  it("reproduces the live case: blot.dev imported 2026-08-10, built 2026-08-15", () => {
    const imported = Date.parse("2026-08-10T03:05:24.587Z");
    // Just under 5 days old at build time — inside the TTL, so this refresh
    // would NOT have fired. Recorded deliberately: the 1,000-credits ads are not
    // evidence that 7 days is the right number, only that "never" is the wrong
    // one. If stale copy reaches an ad again inside a week, shorten the TTL.
    expect(pagesAreStale([page("https://blot.dev", "x", imported)], NOW)).toBe(false);
    // Three more days and it does.
    expect(pagesAreStale([page("https://blot.dev", "x", imported)], NOW + 3 * 864e5)).toBe(true);
  });
});

describe("mergeRefreshedPages", () => {
  const cached = [page("a", "old A", NOW - 1e9), page("b", "old B", NOW - 1e9)];

  it("replaces markdown and stamps the new fetch time", () => {
    const { pages, refreshed } = mergeRefreshedPages(
      cached,
      [{ markdown: "new A", success: true }, { markdown: "new B", success: true }],
      iso(NOW),
    );
    expect(refreshed).toBe(2);
    expect(pages.map((p) => p.markdown)).toEqual(["new A", "new B"]);
    expect(pages.every((p) => p.fetched_at === iso(NOW))).toBe(true);
  });

  it("keeps the cached page when a fetch failed", () => {
    const { pages, refreshed } = mergeRefreshedPages(
      cached,
      [{ markdown: "new A", success: true }, { markdown: "", success: false }],
      iso(NOW),
    );
    expect(refreshed).toBe(1);
    expect(pages[1]).toEqual(cached[1]);
  });

  it("never blanks a cached page with an empty or whitespace result", () => {
    const { pages, refreshed } = mergeRefreshedPages(
      cached,
      [{ markdown: "   ", success: true }, { markdown: undefined, success: true }],
      iso(NOW),
    );
    expect(refreshed).toBe(0);
    expect(pages).toEqual(cached);
  });

  it("keeps the cached page when a result is missing entirely", () => {
    const { pages, refreshed } = mergeRefreshedPages(cached, [], iso(NOW));
    expect(refreshed).toBe(0);
    expect(pages).toEqual(cached);
  });

  it("preserves the url so the set stays re-fetchable", () => {
    const { pages } = mergeRefreshedPages(cached, [{ markdown: "new A", success: true }], iso(NOW));
    expect(pages[0].url).toBe("a");
  });
});

// ── refreshStaleBrandPages ───────────────────────────────────────────────

/**
 * Minimal Supabase stand-in. Records writes so a test can assert what landed,
 * and lets each table's read be scripted per test.
 */
function makeSupabase({ profile, branding, updateError = null }) {
  const writes = [];
  const chain = (table) => {
    const api = {
      select: () => api,
      eq: () => api,
      order: () => api,
      limit: () => api,
      maybeSingle: async () =>
        table === "business_profiles" ? { data: profile } : { data: branding },
      update: (values) => {
        writes.push({ table, values });
        return { eq: async () => ({ error: updateError }) };
      },
    };
    return api;
  };
  return { from: (table) => chain(table), __writes: writes };
}

const PROFILE = { id: "bp1" };
const STALE = [
  { url: "https://blot.dev", markdown: "1,000 free credits", fetched_at: iso(NOW - 1e10) },
  { url: "https://blot.dev/pricing", markdown: "old pricing", fetched_at: iso(NOW - 1e10) },
];

describe("refreshStaleBrandPages", () => {
  beforeEach(() => scrapeMultiplePages.mockReset());

  it("re-fetches stale pages and writes the fresh markdown back", async () => {
    scrapeMultiplePages.mockResolvedValue([
      { markdown: "3,000 free credits", success: true },
      { markdown: "new pricing", success: true },
    ]);
    const supabase = makeSupabase({ profile: PROFILE, branding: { id: "b1", scraped_pages: STALE } });

    const out = await refreshStaleBrandPages({ supabase, userId: "u1", now: NOW });

    expect(out).toEqual({ refreshed: true, reason: "refreshed", pages: 2 });
    expect(scrapeMultiplePages).toHaveBeenCalledWith(
      ["https://blot.dev", "https://blot.dev/pricing"],
      { includeImages: false },
    );
    const brandingWrite = supabase.__writes.find((w) => w.table === "branding");
    expect(brandingWrite.values.scraped_pages[0].markdown).toBe("3,000 free credits");
    // The profile marker moves with it, or buildBrandKit's row ordering drifts.
    expect(supabase.__writes.find((w) => w.table === "business_profiles").values.last_scraped_at)
      .toBe(iso(NOW));
  });

  it("does nothing when the snapshot is still fresh", async () => {
    const fresh = [{ ...STALE[0], fetched_at: iso(NOW - 1000) }];
    const supabase = makeSupabase({ profile: PROFILE, branding: { id: "b1", scraped_pages: fresh } });

    const out = await refreshStaleBrandPages({ supabase, userId: "u1", now: NOW });

    expect(out).toEqual({ refreshed: false, reason: "fresh" });
    expect(scrapeMultiplePages).not.toHaveBeenCalled();
    expect(supabase.__writes).toHaveLength(0);
  });

  it("does not start a first import when nothing has been scraped yet", async () => {
    const supabase = makeSupabase({ profile: PROFILE, branding: { id: "b1", scraped_pages: [] } });
    const out = await refreshStaleBrandPages({ supabase, userId: "u1", now: NOW });
    expect(out).toEqual({ refreshed: false, reason: "no_pages" });
    expect(scrapeMultiplePages).not.toHaveBeenCalled();
  });

  it("no-ops without a business profile", async () => {
    const supabase = makeSupabase({ profile: null, branding: null });
    const out = await refreshStaleBrandPages({ supabase, userId: "u1", now: NOW });
    expect(out).toEqual({ refreshed: false, reason: "no_business_profile" });
  });

  it("leaves the cache untouched when every page fails", async () => {
    scrapeMultiplePages.mockResolvedValue([
      { markdown: "", success: false },
      { markdown: "", success: false },
    ]);
    const supabase = makeSupabase({ profile: PROFILE, branding: { id: "b1", scraped_pages: STALE } });

    const out = await refreshStaleBrandPages({ supabase, userId: "u1", now: NOW });

    expect(out).toEqual({ refreshed: false, reason: "all_pages_failed" });
    expect(supabase.__writes).toHaveLength(0);
  });

  it("never throws when a query blows up — a build must not fail on a bad read", async () => {
    // The outer catch, exercised through the DB rather than the scraper. A
    // rejecting SPY cannot be used here: tinyspy records every call's return
    // value, nothing awaits that recorded copy, and a rejected promise sitting
    // in it is reported as an unhandled rejection even when the code handled it
    // correctly. The scrape's own `.catch` was verified by hand instead — one
    // call, warning logged, {refreshed:false, reason:"scrape_failed"} returned.
    const supabase = {
      from: () => { throw new Error("connection reset"); },
      __writes: [],
    };

    const out = await refreshStaleBrandPages({ supabase, userId: "u1", now: NOW });

    expect(out).toEqual({ refreshed: false, reason: "error" });
  });

  it("writes nothing when the scrape comes back with no usable markdown", async () => {
    scrapeMultiplePages.mockResolvedValue([{ markdown: "", success: true }, { markdown: null, success: true }]);
    const supabase = makeSupabase({ profile: PROFILE, branding: { id: "b1", scraped_pages: STALE } });

    const out = await refreshStaleBrandPages({ supabase, userId: "u1", now: NOW });

    expect(out).toEqual({ refreshed: false, reason: "all_pages_failed" });
    expect(supabase.__writes).toHaveLength(0);
  });

  it("bails rather than scrambling the set when a page has no url", async () => {
    const noUrl = [STALE[0], { markdown: "orphan", fetched_at: iso(NOW - 1e10) }];
    const supabase = makeSupabase({ profile: PROFILE, branding: { id: "b1", scraped_pages: noUrl } });

    const out = await refreshStaleBrandPages({ supabase, userId: "u1", now: NOW });

    expect(out).toEqual({ refreshed: false, reason: "pages_missing_urls" });
    expect(scrapeMultiplePages).not.toHaveBeenCalled();
  });

  it("reports a failed write instead of claiming success", async () => {
    scrapeMultiplePages.mockResolvedValue([
      { markdown: "new", success: true },
      { markdown: "new", success: true },
    ]);
    const supabase = makeSupabase({
      profile: PROFILE,
      branding: { id: "b1", scraped_pages: STALE },
      updateError: { message: "rls" },
    });

    const out = await refreshStaleBrandPages({ supabase, userId: "u1", now: NOW });

    expect(out).toEqual({ refreshed: false, reason: "write_failed" });
  });
});
