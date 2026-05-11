import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { normalizeUrl, urlsMatch, looksLikeTracker, resolveLandingUrl } from "../normalizeUrl";

describe("normalizeUrl", () => {
  describe("normalizeUrl()", () => {
    it("returns null for falsy input", () => {
      expect(normalizeUrl(null)).toBeNull();
      expect(normalizeUrl(undefined)).toBeNull();
      expect(normalizeUrl("")).toBeNull();
    });

    it("returns null for unparseable input", () => {
      expect(normalizeUrl("not a url")).toBeNull();
      expect(normalizeUrl("just-text")).toBeNull();
    });

    it("strips query string and fragment", () => {
      const r = normalizeUrl("https://mystore.com/products/winter-jacket?utm_source=fb&campaign=xyz#desc");
      expect(r.host).toBe("mystore.com");
      expect(r.path).toBe("/products/winter-jacket");
      expect(r.normalized).toBe("mystore.com/products/winter-jacket");
    });

    it("lowercases host and path", () => {
      const r = normalizeUrl("https://MyStore.com/Products/Winter-Jacket");
      expect(r.host).toBe("mystore.com");
      expect(r.path).toBe("/products/winter-jacket");
    });

    it("strips leading www.", () => {
      const r = normalizeUrl("https://www.mystore.com/products/jacket");
      expect(r.host).toBe("mystore.com");
    });

    it("strips trailing slash on path", () => {
      const r = normalizeUrl("https://mystore.com/products/jacket/");
      expect(r.path).toBe("/products/jacket");
    });

    it("preserves single root slash", () => {
      const r = normalizeUrl("https://mystore.com/");
      expect(r.path).toBe("/");
    });

    it("trims whitespace", () => {
      const r = normalizeUrl("  https://mystore.com/x  ");
      expect(r.host).toBe("mystore.com");
    });
  });

  describe("urlsMatch()", () => {
    it("matches identical URLs after normalization", () => {
      expect(urlsMatch(
        "https://mystore.com/products/jacket?utm=fb",
        "https://www.MyStore.com/products/jacket/",
      )).toBe(true);
    });

    it("does NOT match different products on same store (the multi-product fix)", () => {
      expect(urlsMatch(
        "https://mystore.com/products/winter-jacket",
        "https://mystore.com/products/summer-hat",
      )).toBe(false);
    });

    it("does not match different hosts", () => {
      expect(urlsMatch(
        "https://mystore.com/products/jacket",
        "https://otherstore.com/products/jacket",
      )).toBe(false);
    });

    it("returns false on unparseable input", () => {
      expect(urlsMatch("not-a-url", "https://mystore.com/x")).toBe(false);
      expect(urlsMatch(null, "https://mystore.com/x")).toBe(false);
    });
  });

  describe("looksLikeTracker()", () => {
    it("flags known tracker hosts", () => {
      expect(looksLikeTracker("https://linkly.io/abc123")).toBe(true);
      expect(looksLikeTracker("https://triplewhale.com/?out=mystore.com")).toBe(true);
      expect(looksLikeTracker("https://bit.ly/xyz")).toBe(true);
    });

    it("flags tracker path patterns regardless of host", () => {
      expect(looksLikeTracker("https://mystore.com/r/abc")).toBe(true);
      expect(looksLikeTracker("https://mystore.com/go/promo")).toBe(true);
      expect(looksLikeTracker("https://mystore.com/track/abc")).toBe(true);
      expect(looksLikeTracker("https://mystore.com/click/abc")).toBe(true);
    });

    it("does NOT flag normal product URLs", () => {
      expect(looksLikeTracker("https://mystore.com/products/winter-jacket")).toBe(false);
      expect(looksLikeTracker("https://mystore.com/collections/winter")).toBe(false);
    });

    it("returns false on unparseable input", () => {
      expect(looksLikeTracker(null)).toBe(false);
      expect(looksLikeTracker("not-a-url")).toBe(false);
    });
  });

  describe("resolveLandingUrl()", () => {
    let originalFetch;

    beforeEach(() => {
      originalFetch = global.fetch;
    });

    afterEach(() => {
      global.fetch = originalFetch;
    });

    it("returns unresolved for falsy input", async () => {
      const r = await resolveLandingUrl(null, {});
      expect(r).toEqual({ normalized_url: null, method: "unresolved" });
    });

    it("normalizes a direct URL without making any HTTP request", async () => {
      const fetchSpy = vi.fn();
      global.fetch = fetchSpy;
      const r = await resolveLandingUrl("https://mystore.com/products/jacket?utm=fb", {});
      expect(r.normalized_url).toBe("mystore.com/products/jacket");
      expect(r.method).toBe("direct");
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it("follows redirects for tracker URLs and re-normalizes", async () => {
      global.fetch = vi.fn().mockResolvedValueOnce({
        url: "https://mystore.com/products/winter-jacket?utm=tracked",
      });
      const r = await resolveLandingUrl("https://linkly.io/abc123", {});
      expect(r.method).toBe("redirect_followed");
      expect(r.normalized_url).toBe("mystore.com/products/winter-jacket");
      expect(global.fetch).toHaveBeenCalledOnce();
    });

    it("falls back to direct normalization when redirect-follow fails", async () => {
      global.fetch = vi.fn().mockRejectedValueOnce(new Error("network down"));
      const r = await resolveLandingUrl("https://linkly.io/abc123", {});
      expect(r.method).toBe("direct");
      expect(r.normalized_url).toBe("linkly.io/abc123");
    });

    it("writes resolution to cacheUpdates and reads from cache on second call", async () => {
      const cacheUpdates = {};
      global.fetch = vi.fn().mockResolvedValueOnce({
        url: "https://mystore.com/products/jacket",
      });

      const r1 = await resolveLandingUrl("https://linkly.io/abc", { cacheUpdates });
      expect(r1.method).toBe("redirect_followed");
      expect(global.fetch).toHaveBeenCalledOnce();
      expect(cacheUpdates.url_resolutions).toBeDefined();

      // Second call with the same URL — should hit cache, no second fetch.
      // Pass cacheUpdates as `cache` (representing it was persisted between turns).
      const r2 = await resolveLandingUrl("https://linkly.io/abc", { cache: cacheUpdates });
      expect(r2.method).toBe("redirect_followed");
      expect(r2.normalized_url).toBe("mystore.com/products/jacket");
      expect(global.fetch).toHaveBeenCalledOnce(); // still 1, no new fetch
    });

    it("accumulates multiple URL resolutions in cacheUpdates within one turn", async () => {
      const cacheUpdates = {};
      global.fetch = vi.fn();

      await resolveLandingUrl("https://mystore.com/products/jacket-a", { cacheUpdates });
      await resolveLandingUrl("https://mystore.com/products/jacket-b", { cacheUpdates });

      // Both should be in the section
      const entries = Object.values(cacheUpdates.url_resolutions || {});
      expect(entries.length).toBeGreaterThanOrEqual(2);
    });
  });
});
