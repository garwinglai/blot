import { describe, it, expect } from "vitest";
import { normalizeAd } from "../adLibrary";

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
});
