import { describe, it, expect, vi } from "vitest";
import { MEDIA_TYPES, fetchAdvertiserAds, normalizeAd, searchAdLibrary, searchCompanies } from "../adLibrary";
import { scGet } from "../client";

vi.mock("../client", () => ({
  scGet: vi.fn(async () => ({
    searchResults: [
      { ad_archive_id: "1", page_name: "A", snapshot: { body: { text: "a" } } },
      { ad_archive_id: "2", page_name: "B", snapshot: { body: { text: "b" } } },
    ],
    cursor: "next-page-token",
  })),
}));

// Shape captured live from ScrapeCreators (scripts probe, 2026-06).
const VIDEO_AD = {
  ad_archive_id: "887406147719028",
  page_id: "104145318412873",
  page_name: "Uproot Clean",
  is_active: true,
  collation_count: 3,
  start_date: 1779087600, // epoch SECONDS
  publisher_platform: ["FACEBOOK", "INSTAGRAM"],
  url: "https://www.facebook.com/ads/library/?id=887406147719028",
  snapshot: {
    body: { text: "$150 per grooming visit. There's a better way..." },
    title: null,
    link_description: null,
    cta_text: "Shop now",
    videos: [
      {
        video_sd_url: "https://video.fbcdn.net/sd.mp4",
        video_hd_url: "https://video.fbcdn.net/hd.mp4",
        video_preview_image_url: "https://scontent.fbcdn.net/poster.jpg",
      },
    ],
  },
};

describe("normalizeAd", () => {
  it("maps ScrapeCreators ad onto the Meta-shaped CompetitorAdCard contract", () => {
    const ad = normalizeAd(VIDEO_AD);
    expect(ad.id).toBe("887406147719028");
    expect(ad.page_name).toBe("Uproot Clean");
    expect(ad.ad_creative_bodies).toEqual(["$150 per grooming visit. There's a better way..."]);
    expect(ad.publisher_platforms).toEqual(["FACEBOOK", "INSTAGRAM"]);
    expect(ad.ad_snapshot_url).toContain("887406147719028");
    expect(ad.is_active).toBe(true);
    expect(ad.variations).toBe(3);
  });

  it("converts epoch seconds to an ISO start time (not 1970)", () => {
    const ad = normalizeAd(VIDEO_AD);
    expect(ad.ad_delivery_start_time).toBe(new Date(1779087600 * 1000).toISOString());
    expect(new Date(ad.ad_delivery_start_time).getUTCFullYear()).toBeGreaterThan(2024);
  });

  it("extracts video poster as creative image and the playable url", () => {
    const ad = normalizeAd(VIDEO_AD);
    expect(ad.creative_image_url).toBe("https://scontent.fbcdn.net/poster.jpg");
    expect(ad.creative_video_url).toBe("https://video.fbcdn.net/sd.mp4");
  });

  it("falls back to a constructed snapshot url and image-card creative", () => {
    const imageAd = {
      ad_archive_id: "999",
      page_name: "Img Brand",
      snapshot: { body: { text: "hi" }, images: [{ original_image_url: "https://x/i.jpg" }] },
    };
    const ad = normalizeAd(imageAd);
    expect(ad.ad_snapshot_url).toBe("https://www.facebook.com/ads/library/?id=999");
    expect(ad.creative_image_url).toBe("https://x/i.jpg");
    expect(ad.creative_video_url).toBeNull();
    expect(ad.ad_delivery_start_time).toBeNull();
  });

  it("keeps the resized copy alongside the original, for the panel's grid", () => {
    const ad = normalizeAd({
      ad_archive_id: "1",
      snapshot: {
        images: [{
          original_image_url: "https://x/full.jpg",
          resized_image_url: "https://x/small.jpg",
        }],
      },
    });
    expect(ad.creative_image_url).toBe("https://x/full.jpg");
    expect(ad.creative_thumb_url).toBe("https://x/small.jpg");
  });

  it("points both image urls at whichever one Meta gave us", () => {
    const originalOnly = normalizeAd({
      ad_archive_id: "1",
      snapshot: { images: [{ original_image_url: "https://x/full.jpg" }] },
    });
    expect(originalOnly.creative_thumb_url).toBe("https://x/full.jpg");

    const resizedOnly = normalizeAd({
      ad_archive_id: "2",
      snapshot: { images: [{ resized_image_url: "https://x/small.jpg" }] },
    });
    expect(resizedOnly.creative_image_url).toBe("https://x/small.jpg");
  });

  it("uses the poster frame for both on a video ad — there is no smaller one", () => {
    const ad = normalizeAd(VIDEO_AD);
    expect(ad.creative_thumb_url).toBe("https://scontent.fbcdn.net/poster.jpg");
  });
});

describe("searchAdLibrary", () => {
  it("returns normalized ads plus the page cursor for Find-10-more", async () => {
    const { ads, cursor } = await searchAdLibrary({ query: "cat litter", limit: 5 });
    expect(ads).toHaveLength(2);
    expect(ads[0].id).toBe("1");
    expect(cursor).toBe("next-page-token");
  });

  it("throws on a missing query", async () => {
    await expect(searchAdLibrary({})).rejects.toThrow(/query/);
  });

  it("never sends media_type=IMAGE — it is a dead bucket that returns nothing", async () => {
    // Measured 2026-08-10 on "ai advertising agent": ALL and IMAGE_AND_MEME both
    // returned 30 ads, IMAGE returned 0. A chat that answered "statics" was
    // pinned to IMAGE and every later search in it came back empty. Statics must
    // route to IMAGE_AND_MEME, which is what Meta's own UI filter uses.
    expect(MEDIA_TYPES).not.toContain("IMAGE");
    expect(MEDIA_TYPES).toContain("IMAGE_AND_MEME");

    const { scGet } = await import("../client");
    scGet.mockClear();
    await searchAdLibrary({ query: "ai advertising agent", mediaType: "IMAGE" });
    // Not in MEDIA_TYPES, so it falls back to ALL and the param is omitted.
    expect(scGet.mock.calls[0][1]).not.toHaveProperty("media_type");
  });
});

/**
 * ⚠️ THE PER-ADVERTISER READ IS A DIFFERENT ENDPOINT WITH A DIFFERENT ENVELOPE,
 * AND GETTING THE KEY WRONG RETURNS AN EMPTY ARRAY RATHER THAN AN ERROR.
 * `search/ads` replies under `searchResults`; `company/ads` replies under
 * `results`. Reading the wrong one silently shows a competitor with no ads.
 */
describe("fetchAdvertiserAds", () => {
  it("reads `results`, not `searchResults`", async () => {
    const raw = {
      results: [
        { ad_archive_id: "1", page_name: "Furbo", is_active: true, start_date: 1778655600, snapshot: { body: { text: "Hi" } } },
      ],
      searchResultsCount: 833,
      cursor: "abc",
    };
    scGet.mockResolvedValue(raw);
    const out = await fetchAdvertiserAds({ pageId: "9" });
    expect(out.ads).toHaveLength(1);
    expect(out.ads[0].page_name).toBe("Furbo");
    expect(out.totalEver).toBe(833);
    expect(out.cursor).toBe("abc");
  });

  /**
   * ⚠️ A STOPPED AD IS NOT EVIDENCE OF ANYTHING WORKING, which is the whole
   * premise of showing run length. `searchResultsCount` counts everything the
   * page ever ran — 833 for one real brand — so treating it as "running" would
   * be false by an order of magnitude.
   */
  it("drops ads that are no longer running", async () => {
    scGet.mockResolvedValue({
      results: [
        { ad_archive_id: "1", page_name: "Furbo", is_active: true, snapshot: {} },
        { ad_archive_id: "2", page_name: "Furbo", is_active: false, snapshot: {} },
      ],
    });
    const out = await fetchAdvertiserAds({ pageId: "9" });
    expect(out.ads.map((a) => a.id)).toEqual(["1"]);
  });

  it("refuses to call without a page id", async () => {
    await expect(fetchAdvertiserAds({})).rejects.toThrow(/pageId/);
  });
});

/**
 * ⚠️ THE FIRST RESULT IS REGULARLY THE WRONG BRAND, which is the whole reason a
 * picker exists rather than an automatic match. Measured live: "Bloom" returns
 * Asharq Bloomberg, Bloomberg and Mike Bloomberg above anything called Bloom,
 * and "Allbirds" returns the real 267k-like page beside a 32-like "Allbirds
 * Nordic" and an unrelated page filed under Business Supply Service. The fields
 * kept here are the ones that let a human tell those apart.
 */
describe("searchCompanies", () => {
  const RAW = {
    searchResults: [
      {
        page_id: 778794852137593,
        name: "Allbirds",
        category: "Product/service",
        likes: 267643,
        verification: "BLUE_VERIFIED",
        image_uri: "https://cdn/x.jpg",
        ig_username: "allbirds",
        ig_followers: 512629,
        page_alias: "allbirds",
        page_is_deleted: false,
      },
      {
        page_id: 604582059412796,
        name: "Allbirds Nordic",
        category: "Footwear store",
        likes: 32,
        verification: "NOT_VERIFIED",
        ig_username: null,
        ig_followers: null,
        page_is_deleted: false,
      },
      { page_id: 999, name: "Gone", page_is_deleted: true },
      { name: "No id at all" },
    ],
  };

  it("keeps the signals that let someone pick the right page", async () => {
    scGet.mockResolvedValue(RAW);
    const out = await searchCompanies({ query: "Allbirds" });
    expect(out[0]).toMatchObject({
      page_id: "778794852137593",
      page_name: "Allbirds",
      category: "Product/service",
      likes: 267643,
      verified: true,
      instagram_handle: "allbirds",
      instagram_followers: 512629,
    });
    // The near-miss must survive too — hiding it is deciding for the owner.
    expect(out[1]).toMatchObject({ page_name: "Allbirds Nordic", likes: 32, verified: false });
  });

  it("returns the page id as a string, since it is used as a key and an argument", async () => {
    scGet.mockResolvedValue(RAW);
    const out = await searchCompanies({ query: "Allbirds" });
    expect(typeof out[0].page_id).toBe("string");
  });

  it("drops deleted pages and anything with no id — both are dead ends", async () => {
    scGet.mockResolvedValue(RAW);
    const out = await searchCompanies({ query: "Allbirds" });
    expect(out.map((c) => c.page_name)).toEqual(["Allbirds", "Allbirds Nordic"]);
  });

  it("returns nothing rather than throwing when the name matches no advertiser", async () => {
    scGet.mockResolvedValue({ searchResults: [] });
    await expect(searchCompanies({ query: "zzzznotarealbrand" })).resolves.toEqual([]);
  });

  it("refuses to call without a query", async () => {
    await expect(searchCompanies({})).rejects.toThrow(/query/);
  });
});

/**
 * ⚠️ ASKING FOR A STOPPED AD MEANS SENDING status=ALL. The endpoint defaults to
 * ACTIVE, so before this the `activeOnly: false` flag was choosing between the
 * active ads and the active ads — it could never reach a dead one. Measured on
 * Rhykin Pet Co: ACTIVE reports 553 lifetime results, ALL reports 2576.
 */
describe("fetchAdvertiserAds — status", () => {
  /**
   * ⚠️ THE ENDPOINT DEFAULTS TO EVERY COUNTRY, AND THAT MADE THE NUMBERS LIE.
   * The keyword search that finds a competitor is US-scoped, so reading their
   * library worldwide reported a brand as a busy advertiser in a market it had
   * left. Measured on Allbirds: 0 active ads in the US, 30 globally.
   */
  it("reads one market, not every market", async () => {
    scGet.mockResolvedValue({ results: [] });
    await fetchAdvertiserAds({ pageId: "9" });
    expect(scGet).toHaveBeenCalledWith(
      "/v1/facebook/adLibrary/company/ads",
      expect.objectContaining({ country: "US" }),
    );
    await fetchAdvertiserAds({ pageId: "9", country: "GB" });
    expect(scGet).toHaveBeenCalledWith(
      "/v1/facebook/adLibrary/company/ads",
      expect.objectContaining({ country: "GB" }),
    );
  });

  it("asks Meta for ACTIVE by default", async () => {
    scGet.mockResolvedValue({ results: [] });
    await fetchAdvertiserAds({ pageId: "9" });
    expect(scGet).toHaveBeenCalledWith(
      "/v1/facebook/adLibrary/company/ads",
      expect.objectContaining({ status: "ACTIVE" }),
    );
  });

  it("asks for ALL when the caller wants the history", async () => {
    scGet.mockResolvedValue({ results: [] });
    await fetchAdvertiserAds({ pageId: "9", activeOnly: false });
    expect(scGet).toHaveBeenCalledWith(
      "/v1/facebook/adLibrary/company/ads",
      expect.objectContaining({ status: "ALL" }),
    );
  });

  it("lets an explicit status win, so ALL can be read but filtered to the live ones", async () => {
    scGet.mockResolvedValue({
      results: [
        { ad_archive_id: "1", is_active: true, snapshot: {} },
        { ad_archive_id: "2", is_active: false, snapshot: {} },
      ],
      searchResultsCount: 2576,
    });
    const out = await fetchAdvertiserAds({ pageId: "9", status: "ALL", activeOnly: true });
    expect(scGet).toHaveBeenCalledWith(
      "/v1/facebook/adLibrary/company/ads",
      expect.objectContaining({ status: "ALL" }),
    );
    expect(out.ads.map((a) => a.id)).toEqual(["1"]);
    // The lifetime count is the reason to ask for ALL even when showing live only.
    expect(out.totalEver).toBe(2576);
  });
});

/**
 * ⚠️ THE HOST IDENTIFIES THE ADVERTISER; THE URL IS WHERE THE AD GOES. Showing
 * the bare domain and linking to it answers "whose ad is this", not "what is it
 * selling" — an ad pointing at one product page would open the homepage.
 */
describe("normalizeAd — link_url", () => {
  it("keeps the full destination alongside the display host", () => {
    const ad = normalizeAd({
      ad_archive_id: "1",
      snapshot: { link_url: "https://shop.example.com/products/mat?variant=2" },
    });
    expect(ad.link_url).toBe("https://shop.example.com/products/mat?variant=2");
    expect(ad.link_domain).toBe("SHOP.EXAMPLE.COM");
  });

  it("adds a scheme to a bare url rather than producing a dead link", () => {
    const ad = normalizeAd({ ad_archive_id: "1", snapshot: { link_url: "example.com/x" } });
    expect(ad.link_url).toBe("https://example.com/x");
  });

  it("falls back to the first carousel card's destination", () => {
    const ad = normalizeAd({
      ad_archive_id: "1",
      snapshot: { cards: [{ link_url: "https://a.com/1" }, { link_url: "https://a.com/2" }] },
    });
    expect(ad.link_url).toBe("https://a.com/1");
  });

  /**
   * ⚠️ THIS IS A THIRD PARTY'S STRING GOING BEHIND A LINK THE OWNER WILL CLICK.
   * `caption` (which linkDomain also reads) is frequently a bare domain rather
   * than a url, and anything non-http has no business being an href.
   */
  it("refuses any scheme that is not http or https", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd"]) {
      expect(normalizeAd({ ad_archive_id: "1", snapshot: { link_url: bad } }).link_url).toBeNull();
    }
  });

  it("is null when the ad carried no destination at all", () => {
    expect(normalizeAd({ ad_archive_id: "1", snapshot: {} }).link_url).toBeNull();
  });
});
