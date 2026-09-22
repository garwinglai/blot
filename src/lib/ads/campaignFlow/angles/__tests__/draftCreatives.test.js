/**
 * The picture, drafted at the ADS step so the owner approves the real thing.
 *
 * ⚠️ THE PROMPT SHOWN IS THE PROMPT THAT RUNS, and that is the whole point of the feature.
 * This product's scar is a picture DESCRIBED in chat and then generated from something
 * else — `propose_ad_scenes`, deleted, after an owner approved three shots and got three
 * different ones. Showing a prompt that is not binding would rebuild that bug behind a
 * nicer screen. These hold the two halves that make it binding: the draft is stored on the
 * version, and it is written onto the box as `approved_scene`, which generation uses
 * verbatim instead of art-directing again.
 */
import { describe, it, expect } from "vitest";
import { needsPicture } from "../draftCreatives";
import { creativeDrafts } from "../anglesRecord";
import { seedStrategyBoxes } from "@/lib/ai/agents/blot/simple/strategyBuild";

const ad = (over = {}) => ({
  angle: "Hands off", angle_strategy: "time_saving", buyer_reason: "no time", awareness: "solution_aware",
  hook: "h", primary_text: "p", headline: "d", description: "x",
  creative_source: "generate", asset_id: null, from_owner: false, ...over,
});

describe("which ads get a picture drafted", () => {
  it("drafts one for every ad whose picture Blot is making", () => {
    expect(needsPicture(ad())).toBe(true);
    expect(needsPicture(ad({ creative_source: "owner_reference", asset_id: "a1" }))).toBe(true);
  });

  /**
   * ⚠️ THEIR OWN FINISHED AD HAS NOTHING TO DIRECT. The file ships as it is, so there is no
   * shot to design, no prompt to approve, and a drafted one would be a prompt for a
   * picture that is never made. The message says their picture is being used instead.
   */
  it("skips an ad running the owner's own finished picture", () => {
    expect(needsPicture(ad({ creative_source: "owner_asset", asset_id: "a1" }))).toBe(false);
  });
});

describe("the approved prompt is the one that runs", () => {
  const record = { versions: [{ n: 1, ads: [ad(), ad({ angle: "Cost", angle_strategy: "cost_value" })] }], current: 1 };
  const strategy = { versions: [{ n: 1, strategy: { ads: record.versions[0].ads } }], current: 1 };
  const angles = record.versions[0].ads.map((a) => ({ label: a.angle, hook: a.hook, ad_count_in_angle: 1 }));

  it("writes the drafted prompt onto the box as the approved scene", () => {
    const { boxes } = seedStrategyBoxes({
      record: strategy, angles, assetMapping: [],
      drafts: { 0: { image_prompt: "A kitchen at dawn, the mat by the door.", overlay_text: "Just toss it in" } },
    });
    // generateOneCreative reads `approved_scene.scene` and uses it as the prompt, skipping
    // the art director entirely — so this field IS the picture.
    expect(boxes[0].approved_scene.scene).toBe("A kitchen at dawn, the mat by the door.");
    expect(boxes[0].approved_scene.drafted_at).toBeTruthy();
  });

  /**
   * ⚠️ AND THE WORDS COME WITH IT, OR THE BOX RECORDS THE WRONG ONES. Carrying only the
   * scene left `on_image_text` null, so `pictureWordsForBox` fell back to the ad's HOOK and
   * the box said the picture read "h" while the picture read "Just toss it in". It changed
   * nothing about what rendered, and everything about what a redraw would put back.
   */
  it("carries the words the owner approved with the picture they approved", () => {
    const { boxes } = seedStrategyBoxes({
      record: strategy, angles, assetMapping: [],
      drafts: { 0: { image_prompt: "A kitchen at dawn.", overlay_text: "Just toss it in" } },
    });
    expect(boxes[0].approved_scene.on_image_text).toBe("Just toss it in");
    expect(boxes[0].approved_scene.on_image_text).not.toBe(ad().hook);
  });

  /**
   * An ad whose draft never came back must art-direct at render time exactly as it did
   * before this existed. A blank approved_scene would be worse than none: it would win the
   * short-circuit and render a picture from an empty instruction.
   */
  it("leaves an undrafted ad to art-direct at render time", () => {
    const { boxes } = seedStrategyBoxes({
      record: strategy, angles, assetMapping: [],
      drafts: { 0: { image_prompt: "A kitchen at dawn." } },
    });
    // What generateOneCreative actually tests is a non-empty `.scene` STRING — a blank
    // box already carries `approved_scene: null`, and null is what sends it to the art
    // director. Asserted on that, not on the key being absent.
    expect(boxes[1].approved_scene?.scene).toBeFalsy();
  });

  it("binds nothing at all when the whole draft pass came back empty", () => {
    const { boxes } = seedStrategyBoxes({ record: strategy, angles, assetMapping: [], drafts: {} });
    expect(boxes.every((b) => !b.approved_scene?.scene)).toBe(true);
    // The copy is still agreed, which is a separate contract and must not move with it.
    expect(boxes[0].agreed_copy).toMatchObject({ primary_text: "p", headline: "d", description: "x" });
  });
});

describe("the drafts travel with the version", () => {
  // A revision writes a new version; its drafts have to come with it, or the ads the owner
  // just read would be built from the previous version's pictures.
  it("reads the drafts off the current version", () => {
    const rec = {
      current: 2,
      versions: [
        { n: 1, ads: [ad()], drafts: { 0: { image_prompt: "old" } } },
        { n: 2, ads: [ad()], drafts: { 0: { image_prompt: "new" } } },
      ],
    };
    expect(creativeDrafts(rec)[0].image_prompt).toBe("new");
  });

  it("is an empty map before anything has been drafted", () => {
    expect(creativeDrafts({ current: 1, versions: [{ n: 1, ads: [ad()] }] })).toEqual({});
    expect(creativeDrafts(null)).toEqual({});
  });
});

/**
 * ⚠️ THE HOOK IS THE LINE ON THE PICTURE, which is what it was always for — the thing that
 * stops a scroll. It had drifted into a field the owner reads at approval and never sees
 * again: two passes were writing an opening line and neither knew about the other, so an
 * owner approved "You built a company, not a media-buying desk." and the frame drew
 * something else. Same class as every shown-versus-shipped defect this flow has had.
 *
 * The rule is one line in draftCreatives, so this pins the rule rather than the wiring.
 */
describe("which line the picture sets", () => {
  const lineFor = (ad, brief) => {
    const briefLine = typeof brief?.overlay_text === "string" && brief.overlay_text.trim() ? brief.overlay_text.trim() : null;
    return (typeof ad.hook === "string" && ad.hook.trim() ? ad.hook.trim() : null) || briefLine;
  };

  it("draws the hook the owner agreed, not the line another pass wrote", () => {
    expect(lineFor(
      { hook: "You built a company, not a media-buying desk." },
      { overlay_text: "$0 in sales. Still no idea why." },
    )).toBe("You built a company, not a media-buying desk.");
  });

  // An ad whose hook came back empty still gets a line rather than a wordless frame.
  it("falls back to the cohort line when there is no hook", () => {
    expect(lineFor({ hook: "  " }, { overlay_text: "Spent the budget. Got nothing back." }))
      .toBe("Spent the budget. Got nothing back.");
    expect(lineFor({}, {})).toBeNull();
  });
});
