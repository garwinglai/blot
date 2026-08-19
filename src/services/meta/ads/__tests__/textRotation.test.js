import { describe, it, expect } from "vitest";
import { textAssets, buildTextRotationSpec } from "../textRotation";
import { buildPlacementCustomizedSpec } from "../placementCustomization";

const base = {
  imageHash: "hash_1",
  pageId: "page_1",
  instagramUserId: "ig_1",
  linkUrl: "https://blot.dev?utm_source=fb",
  ctaType: "SIGN_UP",
};
const THREE_BODIES = ["Lead body", "Second body", "Third body"];
const TWO_TITLES = ["Lead headline", "Second headline"];

describe("textAssets", () => {
  it("wraps a plain string, so old callers keep working", () => {
    expect(textAssets("One line")).toEqual([{ text: "One line" }]);
  });

  it("sends every wording, in the order it was given", () => {
    expect(textAssets(THREE_BODIES).map((b) => b.text)).toEqual(THREE_BODIES);
  });

  it("drops blanks and repeats rather than sending Meta noise", () => {
    expect(textAssets(["A", "  ", "A", null, "B"])).toEqual([{ text: "A" }, { text: "B" }]);
  });

  it("stops at Meta's five", () => {
    expect(textAssets(["a", "b", "c", "d", "e", "f"])).toHaveLength(5);
  });

  it("returns nothing for nothing", () => {
    expect(textAssets(null)).toEqual([]);
    expect(textAssets("   ")).toEqual([]);
  });
});

describe("buildTextRotationSpec", () => {
  it("ships every body and title Meta will rotate between", () => {
    const spec = buildTextRotationSpec({ ...base, messages: THREE_BODIES, headlines: TWO_TITLES });
    expect(spec.assetFeedSpec.bodies.map((b) => b.text)).toEqual(THREE_BODIES);
    expect(spec.assetFeedSpec.titles.map((t) => t.text)).toEqual(TWO_TITLES);
  });

  /**
   * ⚠️ ONE PICTURE. Pooling images too is Dynamic Creative, and it makes "which
   * angle won" unanswerable for the analyzer — the ad has to stay the unit.
   */
  it("rotates the words and never the picture", () => {
    const spec = buildTextRotationSpec({ ...base, messages: THREE_BODIES, headlines: TWO_TITLES });
    expect(spec.assetFeedSpec.images).toEqual([{ hash: "hash_1" }]);
    expect(spec.assetFeedSpec.ad_formats).toEqual(["SINGLE_IMAGE"]);
  });

  /**
   * An asset_feed_spec holding one of everything is strictly more moving parts
   * for identical delivery, so the caller keeps the plain object_story_spec.
   */
  it("declines when there is nothing to rotate", () => {
    expect(buildTextRotationSpec({ ...base, messages: ["Only"], headlines: ["One"] })).toBeNull();
  });

  it("takes over as soon as either field has a second wording", () => {
    expect(buildTextRotationSpec({ ...base, messages: ["Only"], headlines: TWO_TITLES })).not.toBeNull();
  });

  it("falls back to the image URL when no hash has been cached", () => {
    const spec = buildTextRotationSpec({
      ...base, imageHash: null, imageUrl: "https://cdn/ad.png",
      messages: THREE_BODIES, headlines: TWO_TITLES,
    });
    expect(spec.assetFeedSpec.images).toEqual([{ url: "https://cdn/ad.png" }]);
  });

  it("refuses to build without a page or a picture", () => {
    expect(buildTextRotationSpec({ ...base, pageId: null, messages: THREE_BODIES, headlines: TWO_TITLES })).toBeNull();
    expect(buildTextRotationSpec({
      ...base, imageHash: null, imageUrl: null, messages: THREE_BODIES, headlines: TWO_TITLES,
    })).toBeNull();
  });

  it("gives Instagram placements an identity when one is known", () => {
    const spec = buildTextRotationSpec({ ...base, messages: THREE_BODIES, headlines: TWO_TITLES });
    expect(spec.objectStorySpec).toEqual({ page_id: "page_1", instagram_user_id: "ig_1" });
    const noIg = buildTextRotationSpec({
      ...base, instagramUserId: null, messages: THREE_BODIES, headlines: TWO_TITLES,
    });
    expect(noIg.objectStorySpec).toEqual({ page_id: "page_1" });
  });

  it("only sends descriptions when there are some", () => {
    const withDesc = buildTextRotationSpec({
      ...base, messages: THREE_BODIES, headlines: TWO_TITLES, descriptions: "Built and watched",
    });
    expect(withDesc.assetFeedSpec.descriptions).toEqual([{ text: "Built and watched" }]);
    const without = buildTextRotationSpec({ ...base, messages: THREE_BODIES, headlines: TWO_TITLES });
    expect(without.assetFeedSpec).not.toHaveProperty("descriptions");
  });
});

/**
 * The placement-customized path already shipped an asset_feed_spec to normal ad
 * sets, with one body and one title hardcoded. It carries the rotation too now,
 * so an ad with three crops AND three wordings does not have to pick one feature.
 */
describe("placement customization carries the wordings too", () => {
  const variants = {
    "1:1": { image_url: "https://cdn/square.png" },
    "4:5": { image_url: "https://cdn/portrait.png" },
    "9:16": { image_url: "https://cdn/vertical.png" },
  };

  it("ships every wording alongside the per-placement crops", () => {
    const spec = buildPlacementCustomizedSpec({
      variants, pageId: "page_1", instagramUserId: "ig_1",
      message: THREE_BODIES, headline: TWO_TITLES, description: "Built and watched",
      linkUrl: base.linkUrl, ctaType: base.ctaType,
    });
    expect(spec.assetFeedSpec.bodies.map((b) => b.text)).toEqual(THREE_BODIES);
    expect(spec.assetFeedSpec.titles.map((t) => t.text)).toEqual(TWO_TITLES);
    expect(spec.assetFeedSpec.asset_customization_rules).toHaveLength(3);
  });

  it("still accepts a single string, so nothing that passed one broke", () => {
    const spec = buildPlacementCustomizedSpec({
      variants, pageId: "page_1", instagramUserId: "ig_1",
      message: "One body", headline: "One headline",
      linkUrl: base.linkUrl, ctaType: base.ctaType,
    });
    expect(spec.assetFeedSpec.bodies).toEqual([{ text: "One body" }]);
    expect(spec.assetFeedSpec).not.toHaveProperty("descriptions");
  });
});
