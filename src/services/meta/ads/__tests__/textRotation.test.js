import { describe, it, expect } from "vitest";
import { textAssets, buildTextRotationSpec } from "../textRotation";
import { buildPlacementCustomizedSpec } from "../placementCustomization";

const base = {
  imageHash: "hash_1",
  pageId: "page_1",
  instagramUserId: "ig_1",
  linkUrl: "https://blot.dev?utm_source=fb",
  ctaType: "SIGN_UP",
  // Every case below assumes the ad set can actually hold a rotating ad. The
  // gate itself is exercised on its own further down.
  adSetIsDynamicCreative: true,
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
 * ⚠️ THE GATE THAT THE FIRST REAL LAUNCH TAUGHT US. Meta rejected the push with
 * "Cannot Create Dynamic Creative ad In Non-Dynamic Creative Ad Set": more than
 * one body or title IS Dynamic Creative, it needs is_dynamic_creative on the ad
 * set, and such an ad set holds exactly ONE ad. Blot runs one ad per angle in
 * one ad set, so the whole campaign structure is the thing standing in the way.
 */
describe("the ad set decides, not the number of strings", () => {
  it("builds nothing for an ordinary ad set, however many wordings it is handed", () => {
    expect(buildTextRotationSpec({
      ...base, adSetIsDynamicCreative: false, messages: THREE_BODIES, headlines: TWO_TITLES,
    })).toBeNull();
  });

  it("refuses by default, so a caller that forgets cannot fail a launch", () => {
    const { adSetIsDynamicCreative: _omit, ...noFlag } = base;
    expect(buildTextRotationSpec({ ...noFlag, messages: THREE_BODIES, headlines: TWO_TITLES }))
      .toBeNull();
  });
});

describe("placement customization stays a one-wording path", () => {
  const variants = {
    "1:1": { image_url: "https://cdn/square.png" },
    "4:5": { image_url: "https://cdn/portrait.png" },
    "9:16": { image_url: "https://cdn/vertical.png" },
  };

  /**
   * ⚠️ ONE BODY AND ONE TITLE IS WHAT MAKES THIS PATH LEGAL on an ordinary ad
   * set. A second of either turns it into a Dynamic Creative ad and Meta rejects
   * the whole push — which is exactly how a real launch failed. It truncates
   * rather than refusing, because its job is the per-placement CROP and an ad
   * with three ratios must still ship.
   */
  it("ships the lead wording only, even when handed several", () => {
    const spec = buildPlacementCustomizedSpec({
      variants, pageId: "page_1", instagramUserId: "ig_1",
      message: THREE_BODIES, headline: TWO_TITLES, description: "Built and watched",
      linkUrl: base.linkUrl, ctaType: base.ctaType,
    });
    expect(spec.assetFeedSpec.bodies).toEqual([{ text: "Lead body" }]);
    expect(spec.assetFeedSpec.titles).toEqual([{ text: "Lead headline" }]);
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
