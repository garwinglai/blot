/**
 * Multi-destination landing-page audit: a campaign can point its ads at several pages, and
 * auditing only the single worst leaker leaves the rest undiagnosed. These cover the walk
 * (rank → resolve → dedupe → cap) and the token budget that keeps 3 pages affordable.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const scrapeMock = vi.fn();
const getCreativeMock = vi.fn();

vi.mock("@/services/firecrawl", () => ({ getFirecrawlClient: () => ({ scrape: scrapeMock }) }));
vi.mock("@/services/meta/ads", () => ({ getCreative: (...a) => getCreativeMock(...a) }));
vi.mock("../imageBytes", () => ({
  tileFullPageScreenshot: async () => ({
    tiles: [new Uint8Array([1]), new Uint8Array([2]), new Uint8Array([3])],
    truncated: false,
  }),
}));

const { resolveLandingPages, pickCandidates, destinationKey, clearScrapeCache } = await import("../landingPage");
const { __test__ } = await import("../reason");
const { buildLandingPageBlock } = __test__;

const leaker = (over) => ({
  ref: "ad:0",
  name: "Ad",
  spend: 100,
  funnel_graded: { weak_stage: "add_to_carts", weak_shortfall: 0.5 },
  ...over,
});

beforeEach(() => {
  clearScrapeCache();
  scrapeMock.mockReset();
  getCreativeMock.mockReset();
  scrapeMock.mockResolvedValue({ markdown: "Page copy", screenshot: "https://shot" });
});

describe("pickCandidates — every leaking ad, worst money-loss first", () => {
  it("ranks by spend × shortfall and excludes upper-funnel leaks", () => {
    const ranked = pickCandidates({
      ads: [
        leaker({ ref: "ad:0", spend: 9000, funnel_graded: { weak_stage: "purchases", weak_shortfall: 0.05 } }),
        leaker({ ref: "ad:1", spend: 6000, funnel_graded: { weak_stage: "add_to_carts", weak_shortfall: 0.6 } }),
        leaker({ ref: "ad:2", spend: 99999, funnel_graded: { weak_stage: "clicks", weak_shortfall: 0.9 } }),
      ],
    });
    expect(ranked.map((a) => a.ref)).toEqual(["ad:1", "ad:0"]); // ad:2 excluded, ad:1 bleeds more money
  });
});

describe("destinationKey — what counts as the same page", () => {
  it("collapses trailing slash, hash and host case", () => {
    expect(destinationKey("https://Shop.com/serum/")).toBe(destinationKey("https://shop.com/serum#reviews"));
  });

  it("keeps the query — ?variant= is a genuinely different page", () => {
    expect(destinationKey("https://shop.com/p?variant=1")).not.toBe(destinationKey("https://shop.com/p?variant=2"));
  });
});

describe("resolveLandingPages", () => {
  it("audits each DISTINCT destination and scrapes a shared URL only once", async () => {
    const pages = await resolveLandingPages("tok", {
      ads: [
        leaker({ ref: "ad:0", spend: 900, linkUrl: "https://shop.com/serum" }),
        leaker({ ref: "ad:1", spend: 800, linkUrl: "https://shop.com/serum/" }), // same page
        leaker({ ref: "ad:2", spend: 700, linkUrl: "https://shop.com/quiz" }),
      ],
    });
    expect(pages.map((p) => p.url)).toEqual(["https://shop.com/serum", "https://shop.com/quiz"]);
    expect(scrapeMock).toHaveBeenCalledTimes(2);
  });

  it("caps at 3 distinct destinations", async () => {
    const pages = await resolveLandingPages("tok", {
      ads: [1, 2, 3, 4, 5].map((n) => leaker({ ref: `ad:${n}`, spend: 1000 - n, linkUrl: `https://shop.com/p${n}` })),
    });
    expect(pages).toHaveLength(3);
  });

  it("gives full tiles to the worst bleeder and only above-the-fold to the rest", async () => {
    const [worst, second] = await resolveLandingPages("tok", {
      ads: [
        leaker({ ref: "ad:0", spend: 900, linkUrl: "https://shop.com/a" }),
        leaker({ ref: "ad:1", spend: 100, linkUrl: "https://shop.com/b" }),
      ],
    });
    expect(worst.tiles).toHaveLength(3);
    expect(second.tiles).toHaveLength(1);
    // The secondary page must ADMIT it was cut off, so the model doesn't judge a page it half-saw.
    expect(second.tiles_truncated).toBe(true);
  });

  it("resolves a missing linkUrl via getCreative", async () => {
    getCreativeMock.mockResolvedValue({ linkUrl: "https://shop.com/fetched" });
    const pages = await resolveLandingPages("tok", {
      ads: [leaker({ linkUrl: null, creativeId: "c1" })],
    });
    expect(pages[0].url).toBe("https://shop.com/fetched");
  });

  it("keeps a marker for the worst leaker's unreadable destination, then still audits real pages at full tiles", async () => {
    const pages = await resolveLandingPages("tok", {
      ads: [
        leaker({ ref: "ad:0", spend: 900, linkUrl: null, creativeId: null }),
        leaker({ ref: "ad:1", spend: 100, linkUrl: "https://shop.com/real" }),
      ],
    });
    expect(pages[0].scrapeable).toBe(false);
    expect(pages[0].skipped_reason).toBe("no_destination_url");
    // The first READABLE page still gets the full-page read — the marker carries no tiles.
    expect(pages[1].tiles).toHaveLength(3);
  });

  it("degrades a scrape failure to a marker instead of losing the analysis", async () => {
    scrapeMock.mockRejectedValue(new Error("firecrawl down"));
    const pages = await resolveLandingPages("tok", { ads: [leaker({ linkUrl: "https://shop.com/x" })] });
    expect(pages[0].scrapeable).toBe(false);
    expect(pages[0].skipped_reason).toBe("scrape_error");
  });

  it("returns nothing when no ad leaks at a landing-or-deeper stage", async () => {
    const pages = await resolveLandingPages("tok", {
      ads: [leaker({ funnel_graded: { weak_stage: "clicks", weak_shortfall: 0.9 } })],
    });
    expect(pages).toEqual([]);
    expect(scrapeMock).not.toHaveBeenCalled();
  });
});

describe("scrape cache — one fetch per URL per turn", () => {
  it("shares a single Firecrawl fetch across the analyzer's repeated reads of one page", async () => {
    const facts = { ads: [leaker({ linkUrl: "https://shop.com/serum" })] };
    await resolveLandingPages("tok", facts);
    await resolveLandingPages("tok", facts); // e.g. the plan check hitting the same page
    expect(scrapeMock).toHaveBeenCalledTimes(1);
  });

  it("does NOT cache a failure — one flaky fetch must not kill the page for the rest of the turn", async () => {
    const facts = { ads: [leaker({ linkUrl: "https://shop.com/serum" })] };
    scrapeMock.mockRejectedValueOnce(new Error("blip"));
    const first = await resolveLandingPages("tok", facts);
    expect(first[0].scrapeable).toBe(false);
    const second = await resolveLandingPages("tok", facts);
    expect(second[0].scrapeable).toBe(true);
  });
});

describe("buildLandingPageBlock — multi-page prompt text", () => {
  it("labels each page and tells the model to diagnose every one", () => {
    const block = buildLandingPageBlock([
      { scrapeable: true, url: "https://shop.com/a", ad_name: "A", markdown: "Serum copy", tiles: [1, 2, 3] },
      { scrapeable: true, url: "https://shop.com/b", ad_name: "B", markdown: "Quiz copy", tiles: [1], tiles_truncated: true },
    ]);
    expect(block).toContain("2 distinct destinations");
    expect(block).toContain("PAGE 1 of 2");
    expect(block).toContain("PAGE 2 of 2");
    expect(block).toContain("Serum copy");
    expect(block).toContain("Quiz copy");
    // The half-seen page must be flagged as above-the-fold only.
    expect(block).toContain("ABOVE-THE-FOLD");
  });

  it("renders a single page with no PAGE labels (unchanged from before)", () => {
    const block = buildLandingPageBlock([
      { scrapeable: true, url: "https://shop.com/a", ad_name: "A", markdown: "Serum copy", tiles: [1, 2] },
    ]);
    expect(block).not.toContain("PAGE 1");
    expect(block).toContain("above the fold");
  });

  it("is empty with no pages", () => {
    expect(buildLandingPageBlock([])).toBe("");
    expect(buildLandingPageBlock(undefined)).toBe("");
  });
});
