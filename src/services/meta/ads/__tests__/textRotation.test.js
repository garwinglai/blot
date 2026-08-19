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

  /**
   * ⚠️ NO URL FALLBACK HERE, UNLIKE EVERY OTHER SPEC BUILDER. `link_data.image_hash`
   * is the only form Meta accepts for the required fallback ad, so an image that
   * has not been hashed yet cannot take this path — it drops to a single wording
   * rather than failing the launch.
   */
  it("declines when the image has no durable hash yet", () => {
    expect(buildTextRotationSpec({
      ...base, imageHash: null, imageUrl: "https://cdn/ad.png",
      messages: THREE_BODIES, headlines: TWO_TITLES,
    })).toBeNull();
  });

  it("refuses to build without a page or a destination", () => {
    expect(buildTextRotationSpec({ ...base, pageId: null, messages: THREE_BODIES, headlines: TWO_TITLES })).toBeNull();
    expect(buildTextRotationSpec({ ...base, linkUrl: null, messages: THREE_BODIES, headlines: TWO_TITLES })).toBeNull();
  });

  /**
   * ⚠️ THE TWO FIELDS THAT MAKE THIS LEGAL ON AN ORDINARY AD SET, both learned the
   * hard way. Without optimization_type the ad is Dynamic Creative and Meta
   * rejects the launch; without a concrete link_data it answers "The link field
   * is required", which sounds like a missing URL and is really a missing
   * fallback ad. Verified against a live account.
   */
  it("carries optimization_type DEGREES_OF_FREEDOM", () => {
    const spec = buildTextRotationSpec({ ...base, messages: THREE_BODIES, headlines: TWO_TITLES });
    expect(spec.assetFeedSpec.optimization_type).toBe("DEGREES_OF_FREEDOM");
  });

  it("carries a concrete fallback ad built from the approved wording", () => {
    const spec = buildTextRotationSpec({
      ...base, messages: THREE_BODIES, headlines: TWO_TITLES, descriptions: "A description",
    });
    expect(spec.objectStorySpec.link_data).toMatchObject({
      link: base.linkUrl,
      image_hash: "hash_1",
      message: "Lead body",
      name: "Lead headline",
      description: "A description",
    });
  });

  it("gives Instagram placements an identity when one is known", () => {
    const spec = buildTextRotationSpec({ ...base, messages: THREE_BODIES, headlines: TWO_TITLES });
    expect(spec.objectStorySpec.page_id).toBe("page_1");
    expect(spec.objectStorySpec.instagram_user_id).toBe("ig_1");
    const noIg = buildTextRotationSpec({
      ...base, instagramUserId: null, messages: THREE_BODIES, headlines: TWO_TITLES,
    });
    expect(noIg.objectStorySpec).not.toHaveProperty("instagram_user_id");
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
 * ⚠️ WHAT THE FIRST FAILED LAUNCH ACTUALLY TAUGHT US. The error was
 * "Cannot Create Dynamic Creative ad In Non-Dynamic Creative Ad Set", and the
 * fix is NOT the ad-set flag. An asset_feed_spec with no customization rules
 * reads as Dynamic Creative whatever is in it; optimization_type is the other
 * door, it needs no flag, and an ordinary ad set takes as many of these ads as
 * you like — verified live, two multi-text ads in one normal ad set.
 */
describe("no ad-set flag is needed", () => {
  it("builds on an ordinary ad set, because that is the whole point", () => {
    const spec = buildTextRotationSpec({ ...base, messages: THREE_BODIES, headlines: TWO_TITLES });
    expect(spec).not.toBeNull();
    expect(spec.assetFeedSpec.optimization_type).toBe("DEGREES_OF_FREEDOM");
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
