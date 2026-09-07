import { describe, it, expect } from "vitest";
import { researchCacheKey, researchViewLabel } from "../researchView";

describe("researchViewLabel", () => {
  it("names a keyword search by its phrase", () => {
    expect(researchViewLabel({ term: "merino wool", format: "all", maxDays: "any", sortBy: "relevance" }))
      .toBe("“merino wool”");
  });

  it("names an advertiser wall by whose it is", () => {
    expect(researchViewLabel({ term: "Rhykin Pet Co", pageId: "123", format: "all", maxDays: "any" }))
      .toBe("Rhykin Pet Co's ads");
  });

  it("adds the narrowing control when that is what changed", () => {
    expect(researchViewLabel({ term: "socks", format: "video", maxDays: "any", sortBy: "relevance" }))
      .toBe("“socks”, video ads");
    expect(researchViewLabel({ term: "socks", format: "all", maxDays: "30", sortBy: "longest" }))
      .toBe("“socks”, under 30 days, longest running");
  });

  it("says nothing about controls left at their defaults", () => {
    expect(researchViewLabel({
      term: "socks", format: "all", maxDays: "any", sortBy: "relevance", status: "ACTIVE", country: "US",
    })).toBe("“socks”");
  });

  it("names a status or country the owner moved off the default", () => {
    expect(researchViewLabel({ term: "socks", status: "ALL" })).toBe("“socks”, active and stopped");
    expect(researchViewLabel({ term: "socks", country: "GB" })).toBe("“socks”, GB");
  });

  it("has something to say before anything is searched", () => {
    expect(researchViewLabel({ term: "" })).toBe("Competitor ads");
    expect(researchViewLabel(null)).toBe("Competitor ads");
  });
});

describe("researchCacheKey", () => {
  it("is the same key for the same ask, however it is spelled", () => {
    const a = researchCacheKey({ term: "Merino Wool", country: "US", status: "ACTIVE", media: "ALL" });
    const b = researchCacheKey({ term: " merino wool ", country: "US", status: "ACTIVE", media: "ALL" });
    expect(a).toBe(b);
  });

  /**
   * ⚠️ EVERY PROVIDER PARAMETER HAS TO SPLIT THE KEY. A key that ignored one
   * would serve the wrong corpus out of cache with nothing on screen to say so —
   * the exact failure the per-media cursors already guard against on paging.
   */
  it("separates result sets that came from different provider calls", () => {
    const base = { term: "socks", country: "US", status: "ACTIVE", media: "ALL" };
    const keys = new Set([
      researchCacheKey(base),
      researchCacheKey({ ...base, country: "GB" }),
      researchCacheKey({ ...base, status: "ALL" }),
      researchCacheKey({ ...base, media: "VIDEO" }),
      researchCacheKey({ ...base, pageId: "999" }),
    ]);
    expect(keys.size).toBe(5);
  });

  it("keys an advertiser wall by the page, never by the name shown on it", () => {
    const a = researchCacheKey({ term: "Rhykin Pet Co", pageId: "123", country: "US", status: "ACTIVE" });
    const b = researchCacheKey({ term: "Rhykin", pageId: "123", country: "US", status: "ACTIVE" });
    expect(a).toBe(b);
  });

  it("fills in the same defaults the search does", () => {
    expect(researchCacheKey({ term: "socks" }))
      .toBe(researchCacheKey({ term: "socks", country: "US", status: "ACTIVE", media: "ALL" }));
  });
});
