import { describe, it, expect } from "vitest";

import { allMarkdownFrom, scrapedPagesFrom } from "../crawlToBrandInput";
import { mergeBrandColors } from "../mergeBrandColors";
import { brandAnalysisFrom } from "../brandAnalysisRecord";

/**
 * All three of these were copied into analyzeBrandFromUrl and into
 * api/brand-kit/import and maintained by hand in both. The tests pin the shape
 * the pre-signup lead row and the signed-in brand kit have always stored, so
 * the shared version cannot quietly change either.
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

describe("brandAnalysisFrom", () => {
  const TEXT = { business_name: "Acme", business_description: "We sell beds", colors: ["#aaaaaa"] };
  const INDUSTRY = { label: "Retail", confidence: "high", reasoning: "sells beds" };
  const BRANDING = { colors: { primary: "#111111" }, typography: { fontFamilies: { heading: "Inter", body: "Georgia" } } };

  it("carries every field of the text analysis through", () => {
    const out = brandAnalysisFrom({ textAnalysis: TEXT, industry: INDUSTRY, branding: BRANDING });
    expect(out.business_name).toBe("Acme");
    expect(out.business_description).toBe("We sell beds");
  });

  it("records the classification alongside the canonical label", () => {
    const out = brandAnalysisFrom({ textAnalysis: TEXT, industry: INDUSTRY, branding: BRANDING });
    expect(out.industry).toBe("Retail");
    expect(out.industry_classification).toEqual({
      source: "ai_firecrawl",
      confidence: "high",
      reasoning: "sells beds",
    });
  });

  /**
   * ⚠️ A null label is the CORRECT outcome of a low-confidence classify — it
   * leaves the gate's picker empty instead of prefilling a confident wrong
   * answer, and this is what declares Meta's special_ad_categories.
   */
  it("passes a null industry through rather than inventing one", () => {
    const out = brandAnalysisFrom({
      textAnalysis: TEXT,
      industry: { label: null, confidence: "low", reasoning: "Classification failed." },
      branding: BRANDING,
    });
    expect(out.industry).toBeNull();
    // The model's own free-text industry must not leak back in as a fallback.
    expect(out.industry).not.toBe(TEXT.industry);
  });

  it("merges the palette with the logo first", () => {
    const out = brandAnalysisFrom({
      textAnalysis: TEXT, industry: INDUSTRY, branding: BRANDING, logoColors: ["#C8102E"],
    });
    expect(out.colors).toEqual(["#C8102E", "#111111"]);
  });

  it("reads the detected fonts off Firecrawl's typography", () => {
    const out = brandAnalysisFrom({ textAnalysis: TEXT, industry: INDUSTRY, branding: BRANDING });
    expect(out.detected_fonts).toEqual(["Inter", "Georgia"]);
  });

  it("gives an empty font list when the site declared none", () => {
    const out = brandAnalysisFrom({ textAnalysis: TEXT, industry: INDUSTRY, branding: {} });
    expect(out.detected_fonts).toEqual([]);
  });

  it("produces a complete record from nothing at all", () => {
    const out = brandAnalysisFrom();
    expect(out.industry).toBeUndefined();
    expect(out.colors).toEqual([]);
    expect(out.detected_fonts).toEqual([]);
    expect(out.industry_classification.source).toBe("ai_firecrawl");
  });
});
