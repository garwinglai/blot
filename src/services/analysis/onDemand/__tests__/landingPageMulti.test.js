/**
 * The pieces of the multi-destination read that still live in landingPage.js: ranking the
 * leakers by money lost, deciding what counts as the same page, and the scrape cache.
 *
 * ⚠️ THE WALK ITSELF MOVED to landingPageAudits.js when the analyzer stopped reading pages on its
 * own and started going through auditLandingPage like every other surface. Its tests moved with
 * it — see __tests__/landingPageAudits.test.js.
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

const { pickCandidates, destinationKey, clearScrapeCache, scrapeLandingPage } = await import("../landingPage");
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

// Tested on the primitive itself now. These used to reach the cache through the analyzer's own
// walk, which no longer exists — but the cache was never what that walk was for, and three
// surfaces still share it inside one turn.
describe("scrape cache — one fetch per URL per turn", () => {
  it("shares a single Firecrawl fetch across repeated reads of one page", async () => {
    await scrapeLandingPage("https://shop.com/serum");
    await scrapeLandingPage("https://shop.com/serum"); // e.g. the plan check hitting the same page
    // One page, both devices, once — the second read is served from the cache entirely.
    expect(scrapeMock).toHaveBeenCalledTimes(2);
    // The cache key carries the viewport set, so a mobile-only entry can't be served to a caller
    // that needs desktop too.
    expect(scrapeMock.mock.calls.filter(([, o]) => o.mobile === false)).toHaveLength(1);
  });

  it("does NOT cache a failure — one flaky fetch must not kill the page for the rest of the turn", async () => {
    scrapeMock.mockRejectedValueOnce(new Error("blip"));
    await expect(scrapeLandingPage("https://shop.com/serum")).rejects.toThrow("blip");
    scrapeMock.mockResolvedValue({ markdown: "Page copy", screenshot: "https://shot" });
    expect(await scrapeLandingPage("https://shop.com/serum")).toBeTruthy();
  });
});

/**
 * ⚠️ THE BLOCK CARRIES A FINISHED READ NOW, NOT A PAGE TO REVIEW. It used to ship the page's raw
 * text alongside fourteen screenshots and let the analysis call do the reading — inside a prompt
 * already judging creatives, budgets and audiences. auditLandingPage does that read, so what
 * arrives here is a verdict and findings, and the job left is tying them to the money.
 */
describe("buildLandingPageBlock — multi-page prompt text", () => {
  const page = (over = {}) => ({
    readable: true,
    url: "https://shop.com/a",
    ad_name: "A",
    weak_stage: "add_to_carts",
    audit: { verdict: "fix_first", page_type: "a product page", summary: "Reads well, two frictions.", findings: [], working: [] },
    ...over,
  });

  it("labels each page and tells the model to diagnose every one", () => {
    const block = buildLandingPageBlock([
      page({ audit: { verdict: "fix_first", findings: [{ severity: "critical", issue: "Sells a moisturizer", fix: "Point at the serum" }], working: [] } }),
      page({ url: "https://shop.com/b", ad_name: "B", audit: { verdict: "ready", findings: [], working: [] } }),
    ]);
    expect(block).toContain("2 distinct destinations");
    expect(block).toContain("PAGE 1 of 2");
    expect(block).toContain("PAGE 2 of 2");
    expect(block).toContain("Sells a moisturizer");
    expect(block).toContain("Point at the serum");
    // A page the read found nothing on says so, rather than leaving a gap the model fills.
    expect(block).toMatch(/found nothing wrong/i);
  });

  it("renders a single page with no PAGE labels", () => {
    const block = buildLandingPageBlock([page()]);
    expect(block).not.toContain("PAGE 1");
    expect(block).toContain("fix_first");
  });

  /**
   * ⚠️ THE ANALYSIS CALL NO LONGER SEES THE PAGE, AND HAS TO BE TOLD. Working from another model's
   * findings while believing it looked is how a report invents a detail nobody read — and states
   * it with the authority of the numbers around it.
   */
  it("says plainly that this call did not look at the page", () => {
    const block = buildLandingPageBlock([page()]);
    expect(block).toMatch(/did not see the page/i);
    expect(block).toMatch(/already been read/i);
  });

  it("names the leaking stage so a finding can be tied to it", () => {
    expect(buildLandingPageBlock([page()])).toContain("add_to_carts");
  });

  // Only worth surfacing when it explains a number here — the page read already made the list.
  it("points the call at the money rather than at a second critique", () => {
    expect(buildLandingPageBlock([page()])).toMatch(/explain the .* leak|explains a number/i);
  });

  it("still asks for a manual check when the page could not be read", () => {
    const block = buildLandingPageBlock([{ readable: false, url: "https://shop.com/a", ad_name: "A", weak_stage: "add_to_carts", skipped_reason: "read_error" }]);
    expect(block).toContain("could not be read");
    expect(block).toMatch(/ADVISORY/);
  });

  it("is empty with no pages", () => {
    expect(buildLandingPageBlock([])).toBe("");
    expect(buildLandingPageBlock(undefined)).toBe("");
  });
});

/**
 * content_hash answers "did they change the page since last time". It is about to carry the
 * before/after on the landing-page audit ("was 7.2s, now 2.1s — that is your fix landing"), so a
 * hash that cannot see part of the page is a change-detector with a blind spot.
 */
describe("content_hash fingerprints the WHOLE page, not the part the model was shown", () => {
  // `markdown` is capped at MAX_MARKDOWN_CHARS (25k) for the model's token budget. The back of a
  // page is where shipping, returns, FAQs and reviews live — exactly the copy an owner edits.
  const long = (tail) => `${"Product copy paragraph. ".repeat(1200)}${tail}`;

  beforeEach(() => clearScrapeCache());

  it("sees an edit that falls past the model's text cap", async () => {
    scrapeMock.mockResolvedValue({ markdown: long("Free returns within 30 days."), screenshot: "https://shot" });
    const before = await scrapeLandingPage("https://shop.com/returns-v1");

    clearScrapeCache();
    scrapeMock.mockResolvedValue({ markdown: long("Returns cost $12 and take 6 weeks."), screenshot: "https://shot" });
    const after = await scrapeLandingPage("https://shop.com/returns-v2");

    // The visible half is identical — this is only a real check if the cap actually bit.
    expect(before.markdown).toBe(after.markdown);
    expect(before.markdown_truncated).toBe(true);
    // ...and the fingerprints still differ, because the hash reads the full text.
    expect(before.content_hash).not.toBe(after.content_hash);
  });

  it("still reports the same page as unchanged", async () => {
    scrapeMock.mockResolvedValue({ markdown: "Hero copy, unchanged.", screenshot: "https://shot" });
    const a = await scrapeLandingPage("https://shop.com/same-1");
    clearScrapeCache();
    const b = await scrapeLandingPage("https://shop.com/same-2");
    expect(a.content_hash).toBe(b.content_hash);
    expect(a.content_hash).toBeTruthy();
  });
});

/**
 * ⚠️ THE FORMAT WE ASK FOR IS THE WHOLE FINDING. Firecrawl's `html` is the cleaned,
 * readability-processed document, and cleaning is exactly what strips <script> tags. Measured live
 * on nomohaus.com: `html` came back 244KB with ZERO `<script src>` tags, `rawHtml` 924KB with 83.
 *
 * So the third-party read shipped, passed its own unit tests on hand-written markup, and returned
 * [] on every real page. Nothing failed — an empty list is indistinguishable from a page that
 * genuinely loads nothing third-party, which is why it took a dogfood run to catch. The platform
 * fingerprint kept working the whole time and hid it further, because it also matches CDN hostnames
 * in image and link tags, which cleaning keeps.
 *
 * These assert the REQUEST, not the parse. The parse was never wrong.
 */
describe("asking for the markup that still has the scripts in it", () => {
  beforeEach(() => clearScrapeCache());

  it("requests rawHtml, because `html` has no script tags to read", async () => {
    scrapeMock.mockResolvedValue({ markdown: "Hero", screenshot: "https://shot" });
    await scrapeLandingPage("https://shop.com/formats");
    const formats = scrapeMock.mock.calls[0][1].formats;
    expect(formats).toContain("rawHtml");
    expect(formats).not.toContain("html");
  });

  it("reads the apps off it, which is the half an owner on a hosted platform can act on", async () => {
    scrapeMock.mockResolvedValue({
      markdown: "Hero",
      screenshot: "https://shot",
      rawHtml: `<html><script src="https://cdn.shopify.com/s/x.js"></script>
        <script src="https://static.klaviyo.com/onsite/js/klaviyo.js"></script>
        <script src="https://cdn-widgetsrepository.yotpo.com/w.js"></script></html>`,
    });
    const page = await scrapeLandingPage("https://shop.com/apps");
    expect(page.third_party).toEqual(["klaviyo.com", "shopify.com", "yotpo.com"]);
    // The same markup still answers what the page is built on — one fetch, both facts.
    expect(page.platform).toBe("Shopify");
  });
});
