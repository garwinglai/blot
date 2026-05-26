import { describe, it, expect } from "vitest";
import { buildAssetFeedSpec } from "./buildAssetFeedSpec";

describe("buildAssetFeedSpec", () => {
  const baseParams = {
    landingPageUrl: "https://example.com",
    ctaType: "SHOP_NOW",
    pageId: "page123",
  };

  it("builds spec from generated ads + experiments", () => {
    const result = buildAssetFeedSpec({
      ...baseParams,
      generatedAds: [
        { image_url: "https://img1.com/a.jpg" },
        { image_url: "https://img2.com/b.jpg" },
      ],
      experiments: [{
        primary_text: ["Buy now", "Shop today"],
        headlines: ["Best product", "Top rated"],
        hooks: ["Limited time"], // deprecated — should NOT be folded into bodies
        descriptions: ["Quality guaranteed"],
      }],
    });

    expect(result.assetFeedSpec.images).toHaveLength(2);
    expect(result.assetFeedSpec.bodies).toHaveLength(2); // 2 primary_text (hook ignored)
    expect(result.assetFeedSpec.bodies.map((b) => b.text)).toEqual(["Buy now", "Shop today"]);
    expect(result.assetFeedSpec.titles).toHaveLength(2);
    expect(result.assetFeedSpec.descriptions).toHaveLength(1);
    expect(result.assetFeedSpec.link_urls[0].website_url).toBe("https://example.com");
    expect(result.assetFeedSpec.call_to_action_types).toEqual(["SHOP_NOW"]);
    expect(result.objectStorySpec.page_id).toBe("page123");
  });

  it("deduplicates images", () => {
    const result = buildAssetFeedSpec({
      ...baseParams,
      generatedAds: [
        { image_url: "https://img.com/same.jpg" },
        { image_url: "https://img.com/same.jpg" },
        { image_url: "https://img.com/different.jpg" },
      ],
      experiments: [{ headlines: ["Title"] }],
    });
    expect(result.assetFeedSpec.images).toHaveLength(2);
  });

  it("deduplicates text components", () => {
    const result = buildAssetFeedSpec({
      ...baseParams,
      generatedAds: [{ image_url: "https://img.com/a.jpg" }],
      experiments: [
        { primary_text: ["Same text"], headlines: ["Same title"] },
        { primary_text: ["Same text"], headlines: ["Same title"] },
      ],
    });
    expect(result.assetFeedSpec.bodies).toHaveLength(1); // "Same text" deduplicated
    expect(result.assetFeedSpec.titles).toHaveLength(1); // "Same title" deduplicated
  });

  it("caps at Meta limits (10 images, 5 bodies, 5 titles)", () => {
    const ads = Array.from({ length: 15 }, (_, i) => ({ image_url: `https://img.com/${i}.jpg` }));
    const exp = [{
      primary_text: ["a", "b", "c", "d", "e", "f", "g"],
      headlines: ["h1", "h2", "h3", "h4", "h5", "h6", "h7"],
    }];
    const result = buildAssetFeedSpec({ ...baseParams, generatedAds: ads, experiments: exp });
    expect(result.assetFeedSpec.images).toHaveLength(10);
    expect(result.assetFeedSpec.bodies).toHaveLength(5);
    expect(result.assetFeedSpec.titles).toHaveLength(5);
  });

  it("provides fallback bodies/titles when experiments are empty", () => {
    const result = buildAssetFeedSpec({
      ...baseParams,
      generatedAds: [{ image_url: "https://img.com/a.jpg" }],
      experiments: [],
    });
    expect(result.assetFeedSpec.bodies).toHaveLength(1);
    expect(result.assetFeedSpec.bodies[0].text).toBe("Learn more");
    expect(result.assetFeedSpec.titles).toHaveLength(1);
    expect(result.assetFeedSpec.titles[0].text).toBe("See details");
  });

  it("handles null/undefined inputs gracefully", () => {
    const result = buildAssetFeedSpec({
      ...baseParams,
      generatedAds: null,
      experiments: undefined,
    });
    expect(result.assetFeedSpec.images).toHaveLength(0);
    expect(result.assetFeedSpec.bodies).toHaveLength(1); // fallback
    expect(result.assetFeedSpec.titles).toHaveLength(1); // fallback
  });
});
