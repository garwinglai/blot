import { describe, it, expect } from "vitest";
import {
  buildPlacementCustomizedSpec,
  distinctVariantUrlCount,
  PLACEMENT_GROUPS,
} from "../placementCustomization";

const variants = (urls) => {
  const out = {};
  for (const [ratio, url] of Object.entries(urls)) {
    out[ratio] = { asset_id: `id-${ratio}`, width: 1, height: 1, image_url: url };
  }
  return out;
};

const base = {
  pageId: "page_1",
  instagramUserId: "ig_99",
  message: "Body copy",
  headline: "Headline",
  description: "Desc",
  linkUrl: "https://shop.example.com?utm_source=fb",
  ctaType: "SHOP_NOW",
};

describe("distinctVariantUrlCount", () => {
  it("counts distinct URLs across ratios", () => {
    expect(distinctVariantUrlCount(variants({ "1:1": "a", "4:5": "b", "9:16": "c" }))).toBe(3);
  });
  it("dedupes identical URLs", () => {
    expect(distinctVariantUrlCount(variants({ "1:1": "a", "4:5": "a" }))).toBe(1);
  });
  it("ignores missing / blank URLs", () => {
    expect(distinctVariantUrlCount(variants({ "1:1": "a", "4:5": "  " }))).toBe(1);
    expect(distinctVariantUrlCount(null)).toBe(0);
  });
});

describe("buildPlacementCustomizedSpec — guard rails", () => {
  it("returns null without a pageId", () => {
    expect(
      buildPlacementCustomizedSpec({ ...base, pageId: null, variants: variants({ "1:1": "a", "9:16": "c" }) }),
    ).toBeNull();
  });
  it("returns null with fewer than 2 distinct images (single-image path handles it)", () => {
    expect(buildPlacementCustomizedSpec({ ...base, variants: variants({ "1:1": "a" }) })).toBeNull();
    expect(buildPlacementCustomizedSpec({ ...base, variants: variants({ "1:1": "a", "4:5": "a", "9:16": "a" }) })).toBeNull();
  });
  it("returns null when variants are absent", () => {
    expect(buildPlacementCustomizedSpec({ ...base, variants: null })).toBeNull();
  });
});

describe("buildPlacementCustomizedSpec — full three-ratio set", () => {
  const spec = buildPlacementCustomizedSpec({
    ...base,
    variants: variants({ "1:1": "square.jpg", "4:5": "portrait.jpg", "9:16": "vertical.jpg" }),
  });

  it("emits a minimal object_story_spec with page + instagram identity", () => {
    expect(spec.objectStorySpec).toEqual({ page_id: "page_1", instagram_user_id: "ig_99" });
  });

  it("returns null without an Instagram identity (IG rules would 1772103)", () => {
    expect(
      buildPlacementCustomizedSpec({
        ...base,
        instagramUserId: null,
        variants: variants({ "1:1": "square.jpg", "9:16": "vertical.jpg" }),
      }),
    ).toBeNull();
  });

  it("emits one image per distinct ratio with unique adlabels", () => {
    const { images } = spec.assetFeedSpec;
    expect(images).toHaveLength(3);
    const names = images.map((im) => im.adlabels[0].name);
    expect(new Set(names).size).toBe(3);
  });

  it("ships single body/title/cta (no DCO rotation) + description + ad_format", () => {
    const afs = spec.assetFeedSpec;
    expect(afs.bodies).toEqual([{ text: "Body copy" }]);
    expect(afs.titles).toEqual([{ text: "Headline" }]);
    expect(afs.descriptions).toEqual([{ text: "Desc" }]);
    expect(afs.call_to_action_types).toEqual(["SHOP_NOW"]);
    expect(afs.ad_formats).toEqual(["SINGLE_IMAGE"]);
    expect(afs.link_urls).toEqual([{ website_url: base.linkUrl }]);
  });

  it("maps 9:16 → vertical group, 4:5 → feed group, 1:1 → square group", () => {
    const { images, asset_customization_rules: rules } = spec.assetFeedSpec;
    const urlForRule = (group) => {
      const rule = rules.find((r) => r.customization_spec === PLACEMENT_GROUPS[group]);
      return images.find((im) => im.adlabels[0].name === rule.image_label.name).url;
    };
    expect(urlForRule("vertical")).toBe("vertical.jpg");
    expect(urlForRule("feed")).toBe("portrait.jpg");
    expect(urlForRule("square")).toBe("square.jpg");
  });

  it("produces a rule for every placement group (full coverage)", () => {
    expect(spec.assetFeedSpec.asset_customization_rules).toHaveLength(3);
  });
});

describe("buildPlacementCustomizedSpec — partial variants fall back to primary", () => {
  it("9:16 missing → vertical falls back to 4:5 (fills a vertical screen better than square)", () => {
    const spec = buildPlacementCustomizedSpec({
      ...base,
      variants: variants({ "1:1": "square.jpg", "4:5": "portrait.jpg" }),
    });
    const { images, asset_customization_rules: rules } = spec.assetFeedSpec;
    // vertical + feed both resolve to portrait.jpg → one shared entry; square is its own
    expect(images).toHaveLength(2);
    expect(rules).toHaveLength(3);
    const verticalRule = rules.find((r) => r.customization_spec === PLACEMENT_GROUPS.vertical);
    const feedRule = rules.find((r) => r.customization_spec === PLACEMENT_GROUPS.feed);
    const squareRule = rules.find((r) => r.customization_spec === PLACEMENT_GROUPS.square);
    expect(verticalRule.image_label.name).toBe(feedRule.image_label.name);
    expect(verticalRule.image_label.name).not.toBe(squareRule.image_label.name);
  });

  it("only 1:1 + 9:16 → feed group falls back to 1:1", () => {
    const spec = buildPlacementCustomizedSpec({
      ...base,
      variants: variants({ "1:1": "square.jpg", "9:16": "vertical.jpg" }),
    });
    const { images, asset_customization_rules: rules } = spec.assetFeedSpec;
    const labelUrl = (group) => {
      const rule = rules.find((r) => r.customization_spec === PLACEMENT_GROUPS[group]);
      return images.find((im) => im.adlabels[0].name === rule.image_label.name).url;
    };
    expect(labelUrl("feed")).toBe("square.jpg");
    expect(labelUrl("vertical")).toBe("vertical.jpg");
  });

  it("omits descriptions when none provided", () => {
    const spec = buildPlacementCustomizedSpec({
      ...base,
      description: "",
      variants: variants({ "1:1": "square.jpg", "9:16": "vertical.jpg" }),
    });
    expect(spec.assetFeedSpec.descriptions).toBeUndefined();
  });
});
