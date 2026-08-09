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
// Whole-module mock — must re-export everything landingPage.js reads from it, or the missing
// export surfaces as "scrape called 0 times" rather than as an import error.
vi.mock("../imageBytes", () => ({
  VIEWPORT_KEYS: ["mobile", "desktop"],
  tileFullPageScreenshot: async (_url, viewport) => ({
    tiles: viewport === "desktop"
      ? [new Uint8Array([9]), new Uint8Array([8])]
      : [new Uint8Array([1]), new Uint8Array([2]), new Uint8Array([3])],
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

  // Meta appends tracking to practically every ad link, so this is the COMMON case: several ads
  // pointing at one product page. Caught live, where ?utm_source=fb made the analyzer scrape the
  // same 20k-char page twice and hand it to the model as two separate destinations.
  it("ignores tracking params, which say who sent the visitor and not what they see", () => {
    const plain = destinationKey("https://shop.com/p");
    expect(destinationKey("https://shop.com/p?utm_source=fb&utm_campaign=x")).toBe(plain);
    expect(destinationKey("https://shop.com/p?fbclid=abc123")).toBe(plain);
    expect(destinationKey("https://shop.com/p?gclid=x&ttclid=y&msclkid=z")).toBe(plain);
  });

  it("still separates a real variant carrying tracking alongside it", () => {
    expect(destinationKey("https://shop.com/p?variant=1&utm_source=fb"))
      .toBe(destinationKey("https://shop.com/p?variant=1&fbclid=zzz"));
    expect(destinationKey("https://shop.com/p?variant=1&utm_source=fb"))
      .not.toBe(destinationKey("https://shop.com/p?variant=2&utm_source=fb"));
  });

  it("does not care what order the params arrived in", () => {
    expect(destinationKey("https://shop.com/p?color=red&size=l"))
      .toBe(destinationKey("https://shop.com/p?size=l&color=red"));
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
    // The worst bleeder is read on both devices (2 scrapes); the second page is read on the
    // phone's first screen alone, so it costs 1. Scraping its desktop render would buy an image
    // that gets thrown away.
    expect(scrapeMock).toHaveBeenCalledTimes(3);
    expect(scrapeMock.mock.calls.filter(([, opts]) => opts.mobile === true)).toHaveLength(2);
    expect(scrapeMock.mock.calls.filter(([, opts]) => opts.mobile === false)).toHaveLength(1);
  });

  it("caps at 3 distinct destinations", async () => {
    const pages = await resolveLandingPages("tok", {
      ads: [1, 2, 3, 4, 5].map((n) => leaker({ ref: `ad:${n}`, spend: 1000 - n, linkUrl: `https://shop.com/p${n}` })),
    });
    expect(pages).toHaveLength(3);
  });

  it("gives the worst bleeder both devices in full and the rest only the phone's first screen", async () => {
    const [worst, second] = await resolveLandingPages("tok", {
      ads: [
        leaker({ ref: "ad:0", spend: 900, linkUrl: "https://shop.com/a" }),
        leaker({ ref: "ad:1", spend: 100, linkUrl: "https://shop.com/b" }),
      ],
    });
    expect(worst.viewports.mobile.tiles).toHaveLength(3);
    expect(worst.viewports.desktop.tiles).toHaveLength(2);

    // Token budget: 3 pages x both devices in full would dominate the analysis call for a second
    // opinion on a page leaking less money. Phone survives the cut; desktop does not.
    expect(second.viewports.mobile.tiles).toHaveLength(1);
    expect(second.viewports.desktop).toBeNull();
    // The secondary page must ADMIT it was cut off, so the model doesn't judge a page it half-saw.
    expect(second.viewports.mobile.tiles_truncated).toBe(true);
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
    expect(pages[1].viewports.mobile.tiles).toHaveLength(3);
    expect(pages[1].viewports.desktop.tiles).toHaveLength(2);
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
    // One page, both devices, once — the second read is served from the cache entirely.
    expect(scrapeMock).toHaveBeenCalledTimes(2);
    // The cache key carries the viewport set, so a mobile-only read can't be served a
    // mobile-only entry to a caller that needs desktop too.
    expect(scrapeMock.mock.calls.filter(([, o]) => o.mobile === false)).toHaveLength(1);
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
      { scrapeable: true, url: "https://shop.com/a", ad_name: "A", markdown: "Serum copy", viewports: { mobile: { tiles: [1, 2, 3] }, desktop: { tiles: [9, 8] } } },
      { scrapeable: true, url: "https://shop.com/b", ad_name: "B", markdown: "Quiz copy", viewports: { mobile: { tiles: [1], tiles_truncated: true }, desktop: null } },
    ]);
    expect(block).toContain("2 distinct destinations");
    expect(block).toContain("PAGE 1 of 2");
    expect(block).toContain("PAGE 2 of 2");
    expect(block).toContain("Serum copy");
    expect(block).toContain("Quiz copy");
    // The half-seen page must ADMIT it, so the model doesn't judge a page it barely saw.
    expect(block).toContain("FIRST SCREEN");
  });

  it("renders a single page with no PAGE labels (unchanged from before)", () => {
    const block = buildLandingPageBlock([
      { scrapeable: true, url: "https://shop.com/a", ad_name: "A", markdown: "Serum copy", viewports: { mobile: { tiles: [1, 2] }, desktop: { tiles: [9] } } },
    ]);
    expect(block).not.toContain("PAGE 1");
    expect(block).toContain("before scrolling");
  });

  it("is empty with no pages", () => {
    expect(buildLandingPageBlock([])).toBe("");
    expect(buildLandingPageBlock(undefined)).toBe("");
  });
});
