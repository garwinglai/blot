import { describe, it, expect } from "vitest";
import { toPreviewProps } from "../SetupAdPane";

describe("toPreviewProps — what the placement preview is fed", () => {
  it("reads the copy off ad.creative, where transformAd actually puts it", () => {
    // Reading headline/body off the ad itself returns undefined and renders an empty card.
    const p = toPreviewProps({
      creative: {
        title: "Get 20% off", body: "Ends Sunday", description: "Free shipping",
        callToAction: "SHOP_NOW", linkUrl: "https://x.com/p", imageUrl: "https://cdn/img.jpg",
      },
    }, { name: "Acme", avatar_url: null });
    expect(p.copy).toEqual({ primary_text: "Ends Sunday", headline: "Get 20% off", description: "Free shipping" });
    expect(p.destinationUrl).toBe("https://x.com/p");
    expect(p.cta).toBe("SHOP_NOW");
    expect(p.asset).toEqual({ url: "https://cdn/img.jpg", mime_type: "image/jpeg" });
    expect(p.brand.name).toBe("Acme");
  });

  it("falls back to the thumbnail, so a video ad still previews its first frame", () => {
    const p = toPreviewProps({ creative: { videoId: "v1", thumbnailUrl: "https://cdn/thumb.jpg" } }, {});
    expect(p.asset.url).toBe("https://cdn/thumb.jpg");
    expect(p.asset.mime_type).toBe("image/jpeg");
  });

  it("survives an ad with no creative at all", () => {
    const p = toPreviewProps({}, {});
    expect(p.asset).toBeNull();
    expect(p.copy.headline).toBe("");
    expect(p.brand.name).toBe("Your Brand");
  });
});
