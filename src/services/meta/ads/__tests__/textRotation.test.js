import { describe, it, expect } from "vitest";
import { textAssets, buildTextRotationSpec } from "../textRotation";
import { buildPlacementCustomizedSpec } from "../placementCustomization";
import { META_CTAS } from "@/lib/ai/agents/blot/creativePhase/generation/singleAdSchema";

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

/**
 * ⚠️ THE FIRST LIVE PUSH LANDED THE WORDINGS AND LOST EVERYTHING ELSE. Reading the
 * creative back off Meta showed it had kept bodies, titles, descriptions, images
 * and optimization_type, and silently dropped link_urls, call_to_action_types and
 * ad_formats. Under DEGREES_OF_FREEDOM the feed spec supplies TEXT and link_data
 * IS the ad, so the owner saw an unset Destination and a "No button" CTA.
 */
describe("the ad Meta actually renders", () => {
  const spec = () => buildTextRotationSpec({
    ...base, messages: THREE_BODIES, headlines: TWO_TITLES, descriptions: "A description",
  });

  it("puts the destination on link_data, where Meta reads it", () => {
    expect(spec().objectStorySpec.link_data.link).toBe(base.linkUrl);
  });

  it("puts the button on link_data, or the ad ships with none", () => {
    expect(spec().objectStorySpec.link_data.call_to_action)
      .toEqual({ type: "SIGN_UP", value: { link: base.linkUrl } });
  });

  /**
   * ⚠️ NO SUBSTITUTION. The button on the ad is the button the owner approved in
   * Blot's plan, exactly. GET_STARTED was briefly mapped to SIGN_UP here because
   * link_data refuses it, which is worse than not offering it: the ad quietly
   * carries a button nobody chose. It was removed from META_CTAS instead.
   */
  it("sends the plan's CTA exactly as chosen", () => {
    for (const cta of META_CTAS) {
      const s = buildTextRotationSpec({ ...base, ctaType: cta, messages: THREE_BODIES, headlines: TWO_TITLES });
      expect(s.objectStorySpec.link_data.call_to_action.type).toBe(cta);
    }
  });

  /**
   * ⚠️ THE MENU AND WHAT SHIPS MUST BE THE SAME SET, or the dashboard promises a
   * button the push cannot deliver. All 14 were probed live: GET_STARTED alone
   * failed, and it is gone. Re-probe before adding one.
   */
  it("offers no button Meta will not take on this path", () => {
    expect(META_CTAS).not.toContain("GET_STARTED");
  });

  /**
   * ⚠️ "OPTIMIZE TEXT PER PERSON" IS NOT THE ROTATION SWITCH, and it was briefly
   * opted in here on the assumption that it was. Ads Manager says what it does:
   * "allow text to swap between fields, such as showing your headline as primary
   * text". That moves copy between slots written for different jobs and lengths,
   * which may win and is not free. Rotation across the supplied wordings is what
   * the feed spec itself does.
   */
  it("leaves text swapping off unless the plan asked for it", () => {
    expect(spec().degreesOfFreedomSpec.creative_features_spec.text_optimizations)
      .toEqual({ enroll_status: "OPT_OUT" });
  });

  it("enrols when the plan decided to", () => {
    const s = buildTextRotationSpec({
      ...base, messages: THREE_BODIES, headlines: TWO_TITLES, optimizeTextPerPerson: true,
    });
    expect(s.degreesOfFreedomSpec.creative_features_spec.text_optimizations)
      .toEqual({ enroll_status: "OPT_IN" });
  });

  /**
   * ⚠️ text_generation SITS BESIDE IT AND HAS META WRITE NEW COPY. Others in the
   * same list of 82 edit the picture. Exactly one feature is ever named here.
   */
  it("names one feature only, and never the one that rewrites copy", () => {
    for (const on of [true, false]) {
      const s = buildTextRotationSpec({
        ...base, messages: THREE_BODIES, headlines: TWO_TITLES, optimizeTextPerPerson: on,
      });
      expect(Object.keys(s.degreesOfFreedomSpec.creative_features_spec)).toEqual(["text_optimizations"]);
    }
  });
});
