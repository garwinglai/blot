import { describe, it, expect, vi } from "vitest";
import { MEDIA_TYPES, fetchAdvertiserAds, normalizeAd, searchAdLibrary } from "../adLibrary";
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
