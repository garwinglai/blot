import { describe, it, expect } from "vitest";
import { __test__ } from "./landingUrls";

const { extractLandingFromCreative, bodySnippet } = __test__;

describe("extractLandingFromCreative", () => {
  it("returns nulls when creative is null/undefined", () => {
    expect(extractLandingFromCreative(null)).toEqual({ landing_url: null, headline: null, body: null });
    expect(extractLandingFromCreative(undefined)).toEqual({ landing_url: null, headline: null, body: null });
  });

  it("prefers object_story_spec.link_data fields over top-level", () => {
    const creative = {
      link_url: "https://OUTDATED.example.com",
      title: "Outdated headline",
      body: "Outdated body",
      object_story_spec: {
        link_data: {
          link: "https://shop.example.com/products/snowboard",
          name: "Hydrogen Snowboard",
          message: "Built for powder days. Free shipping.",
        },
      },
    };
    const result = extractLandingFromCreative(creative);
    expect(result.landing_url).toBe("https://shop.example.com/products/snowboard");
    expect(result.headline).toBe("Hydrogen Snowboard");
    expect(result.body).toBe("Built for powder days. Free shipping.");
  });

  it("falls back to call_to_action.value.link when link_data.link is absent", () => {
    const creative = {
      object_story_spec: {
        link_data: {
          name: "Product Headline",
          message: "Body copy",
          call_to_action: { value: { link: "https://shop.example.com/cta-link" } },
        },
      },
    };
    expect(extractLandingFromCreative(creative).landing_url).toBe("https://shop.example.com/cta-link");
  });

  it("handles video_data ads — landing on call_to_action.value.link", () => {
    const creative = {
      object_story_spec: {
        video_data: {
          title: "Video headline",
          message: "Video body",
          call_to_action: { value: { link: "https://shop.example.com/video-cta" } },
        },
      },
    };
    const result = extractLandingFromCreative(creative);
    expect(result.landing_url).toBe("https://shop.example.com/video-cta");
    expect(result.headline).toBe("Video headline");
    expect(result.body).toBe("Video body");
  });

  it("extracts from asset_feed_spec when DCO/Advantage+ creative", () => {
    const creative = {
      asset_feed_spec: {
        link_urls: [
          { website_url: "https://shop.example.com/products/dco-variant-1" },
          { website_url: "https://shop.example.com/products/dco-variant-2" },
        ],
        titles: [{ text: "DCO Headline 1" }],
        bodies: [{ text: "DCO body copy" }],
      },
    };
    const result = extractLandingFromCreative(creative);
    expect(result.landing_url).toBe("https://shop.example.com/products/dco-variant-1");
    expect(result.headline).toBe("DCO Headline 1");
    expect(result.body).toBe("DCO body copy");
  });

  it("uses top-level fields as last resort when no nested structures present", () => {
    const creative = {
      link_url: "https://shop.example.com/legacy",
      title: "Legacy title",
      body: "Legacy body",
    };
    const result = extractLandingFromCreative(creative);
    expect(result.landing_url).toBe("https://shop.example.com/legacy");
    expect(result.headline).toBe("Legacy title");
    expect(result.body).toBe("Legacy body");
  });

  it("returns null when creative has no usable fields anywhere", () => {
    const creative = { id: "creative-123", name: "internal-name" };
    expect(extractLandingFromCreative(creative)).toEqual({
      landing_url: null,
      headline: null,
      body: null,
    });
  });

  it("falls back to top-level link_url even with link_data present (defensive)", () => {
    // Some legacy creatives carry an empty link_data shell and a populated
    // top-level link_url. Walk through with link_data first; when its link
    // is missing AND no call_to_action, top-level link_url wins.
    const creative = {
      link_url: "https://shop.example.com/legacy-fallback",
      object_story_spec: {
        link_data: { name: "headline", message: "body" },
      },
    };
    expect(extractLandingFromCreative(creative).landing_url).toBe("https://shop.example.com/legacy-fallback");
  });
});

describe("bodySnippet", () => {
  it("returns null for null/undefined/non-strings", () => {
    expect(bodySnippet(null)).toBeNull();
    expect(bodySnippet(undefined)).toBeNull();
    expect(bodySnippet(123)).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(bodySnippet("")).toBeNull();
    expect(bodySnippet("   ")).toBe("");
  });

  it("returns trimmed body when under length cap", () => {
    expect(bodySnippet("  Short copy.  ")).toBe("Short copy.");
  });

  it("truncates long bodies to 200 chars + ellipsis", () => {
    const long = "a".repeat(300);
    const result = bodySnippet(long);
    expect(result.length).toBeLessThanOrEqual(202); // 200 + ellipsis fudge
    expect(result.endsWith("…")).toBe(true);
  });
});
