import { describe, it, expect } from "vitest";

import { allMarkdownFrom, scrapedPagesFrom } from "../crawlToBrandInput";
import { mergeBrandColors } from "../mergeBrandColors";

/**
 * These two were copied into analyzeBrandFromUrl and api/brand-kit/import and
 * maintained by hand in both. The tests pin the shape the pre-signup lead row
 * and the signed-in brand kit have always stored, so the shared version cannot
 * quietly change either.
 */

const CRAWL = {
  homepage: { markdown: "# Home", metadata: { sourceURL: "https://x.com/" } },
  additionalPages: [
    { url: "https://x.com/about", markdown: "# About" },
    { markdown: "# Shop", metadata: { sourceURL: "https://x.com/shop" } },
  ],
};

describe("allMarkdownFrom", () => {
  it("joins every page with the separator the analysers expect", () => {
    expect(allMarkdownFrom(CRAWL)).toBe("# Home\n\n---\n\n# About\n\n---\n\n# Shop");
  });

  it("keeps a page's slot when its markdown is missing", () => {
    const out = allMarkdownFrom({ homepage: {}, additionalPages: [{ markdown: "# A" }] });
    expect(out).toBe("\n\n---\n\n# A");
  });

  it("returns an empty document for a crawl that came back with nothing", () => {
    expect(allMarkdownFrom(null)).toBe("");
    expect(allMarkdownFrom({})).toBe("");
  });
});

describe("scrapedPagesFrom", () => {
  it("keeps url + markdown for every page that has text", () => {
    const pages = scrapedPagesFrom(CRAWL, "https://asked-for.com");
    expect(pages.map((p) => p.url)).toEqual([
      "https://x.com/",
      "https://x.com/about",
      "https://x.com/shop",
    ]);
    expect(pages.every((p) => typeof p.fetched_at === "string")).toBe(true);
  });

  it("falls back to the URL asked for when the homepage carries no metadata", () => {
    const pages = scrapedPagesFrom({ homepage: { markdown: "# H" } }, "https://asked-for.com");
    expect(pages[0].url).toBe("https://asked-for.com");
  });

  /** ⚠️ A page with no markdown is dropped, not stored as a null entry. */
  it("drops a page that came back empty rather than storing a hole", () => {
    const pages = scrapedPagesFrom(
      { homepage: {}, additionalPages: [{ url: "https://x/a" }, { url: "https://x/b", markdown: "hi" }] },
      "https://x",
    );
    expect(pages).toHaveLength(1);
    expect(pages[0].url).toBe("https://x/b");
  });

  it("returns an empty list for a crawl that came back with nothing", () => {
    expect(scrapedPagesFrom(null, "https://x")).toEqual([]);
  });
});

describe("mergeBrandColors", () => {
  it("puts the logo's own colours first", () => {
    const out = mergeBrandColors(["#111111", "#222222"], { primary: "#999999" }, ["#aaaaaa"]);
    expect(out).toEqual(["#111111", "#222222"]);
  });

  it("falls through to the stylesheet when the logo is monochrome", () => {
    const out = mergeBrandColors([], { primary: "#C8102E", secondary: "#000000" }, ["#aaaaaa"]);
    expect(out).toEqual(["#C8102E", "#000000"]);
  });

  /** ⚠️ lululemon: primary IS secondary, and duplicate keys crashed React. */
  it("dedupes case and hash insensitively", () => {
    const out = mergeBrandColors(["#C8102E"], { primary: "c8102e", secondary: "#C8102E" }, ["#0A0A0A"]);
    expect(out).toEqual(["#C8102E", "#0A0A0A"]);
  });

  it("uses the model's colours only to fill what is still missing", () => {
    expect(mergeBrandColors([], {}, ["#aaaaaa", "#bbbbbb", "#cccccc"])).toEqual(["#aaaaaa", "#bbbbbb"]);
  });

  it("survives junk in any of the three readings", () => {
    expect(mergeBrandColors(null, null, null)).toEqual([]);
    expect(mergeBrandColors("nope", undefined, "nope")).toEqual([]);
  });
});
