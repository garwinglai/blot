import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (p) => readFileSync(join(process.cwd(), p), "utf8");

/**
 * ⚠️ THE CACHE IS THE ONLY PERFORMANCE LEVER THIS PANEL HAS. A live Ad Library
 * search measured ~7s; everything else in an open is tens of milliseconds. Every
 * failure guarded here is silent — the panel still works, it just goes back to
 * paying seven seconds and a provider call per open.
 */
describe("the ad library search cache", () => {
  const cache = read("src/lib/ads/research/searchCache.js");
  const route = read("src/app/api/research/search/route.js");

  /**
   * ⚠️ AN IN-PROCESS Map IS BARELY A CACHE. One per serverless instance means the
   * hit rate is however often two opens land on the same warm lambda — near zero
   * across users. The Data Cache behind unstable_cache is shared across every
   * instance and region, which is the difference between "first open of the day"
   * and "first open of this lambda".
   */
  it("is shared across instances, not one Map per lambda", () => {
    expect(cache).toContain('from "next/cache"');
    expect(cache).toContain("unstable_cache");
    expect(cache).not.toContain("new Map()");
  });

  /**
   * ⚠️ THE PARAMETERS MUST REACH THE KEY, NOT JUST THE CLOSURE. unstable_cache
   * keys on the array it is handed; a query that only lives in the closure means
   * every search reads back the first one ever cached, which looks exactly like
   * the provider returning the wrong ads for the right phrase.
   */
  it("keys on the whole parameter set", () => {
    const key = cache.slice(cache.indexOf("const key = ["), cache.indexOf("return unstable_cache"));
    for (const part of ["query", "country", "mediaType", "status"]) {
      expect(key, `${part} must be in the cache key`).toContain(part);
    }
  });

  /**
   * ⚠️ NO USER ID IN THE KEY, EVER. An Ad Library search is one public result set
   * with no per-user data in it, which is exactly what makes one owner's page safe
   * to serve to the next — and what makes the cache worth having. Keying per owner
   * gives up nearly all of the saving.
   */
  it("shares one entry across owners", () => {
    expect(cache).not.toMatch(/user[_.]?id/i);
  });

  /**
   * ⚠️ PAGING IS NEVER CACHED. A cursor is a position in a live result set, so
   * serving a stale one appends ads that overlap or skip what is already loaded.
   */
  it("caches first pages only", () => {
    expect(route).toContain("cursor ? await fetchPage() : await cachedFirstPage(");
  });

  /**
   * ⚠️ A HIT AND A MISS RETURN BYTE-IDENTICAL JSON. Without a duration in the log
   * there is no way to tell "the panel feels slow" from "the panel called the
   * provider" — which is the difference between a fixable problem and Meta's own
   * latency.
   */
  it("logs how long the page actually took", () => {
    expect(route).toContain("Date.now() - started");
    expect(route).toContain("[research/search]");
  });
});
