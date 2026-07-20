import { describe, it, expect } from "vitest";
import { applyAssetMapping } from "../seedCohort";

const ASSET_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ASSET_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ASSET_C = "cccccccc-cccc-cccc-cccc-cccccccccccc";

function boxes() {
  return [
    { ad_index: 0, provided_image: null },
    { ad_index: 1, provided_image: null },
    { ad_index: 2, provided_image: null },
  ];
}

describe("applyAssetMapping — bind user images onto boxes, never silently drop", () => {
  it("honors a valid ad_index hint that lands on an empty box", () => {
    const { boxes: out, placed, unplaceable } = applyAssetMapping(boxes(), [
      { ad_index: 1, asset_id: ASSET_A, use: "drop_in", reasoning: "finished ad" },
    ]);
    expect(out[0].provided_image).toBeNull();
    expect(out[1].provided_image).toEqual({ asset_id: ASSET_A, use: "drop_in" });
    expect(out[2].provided_image).toBeNull();
    expect(placed).toEqual([ASSET_A]);
    expect(unplaceable).toEqual([]);
  });

  it("carries each distinct use through (drop_in / like_this / seed)", () => {
    const { boxes: out } = applyAssetMapping(boxes(), [
      { ad_index: 0, asset_id: ASSET_A, use: "like_this", reasoning: "" },
      { ad_index: 2, asset_id: ASSET_B, use: "seed", reasoning: "" },
    ]);
    expect(out[0].provided_image).toEqual({ asset_id: ASSET_A, use: "like_this" });
    expect(out[2].provided_image).toEqual({ asset_id: ASSET_B, use: "seed" });
  });

  it("defaults missing use to drop_in", () => {
    const { boxes: out } = applyAssetMapping(boxes(), [{ ad_index: 0, asset_id: ASSET_A, reasoning: "" }]);
    expect(out[0].provided_image).toEqual({ asset_id: ASSET_A, use: "drop_in" });
  });

  it("RESCUES an out-of-range ad_index onto the next open box (never drops the image)", () => {
    // The trust bug: a wrong global index used to vanish the user's creative.
    const { boxes: out, placed, unplaceable } = applyAssetMapping(boxes(), [
      { ad_index: 9, asset_id: ASSET_A, use: "drop_in" },
    ]);
    expect(out[0].provided_image).toEqual({ asset_id: ASSET_A, use: "drop_in" }); // landed on box 0
    expect(placed).toEqual([ASSET_A]);
    expect(unplaceable).toEqual([]);
  });

  it("RESCUES on a colliding ad_index — two images both guessing index 0 both land", () => {
    const { boxes: out, placed } = applyAssetMapping(boxes(), [
      { ad_index: 0, asset_id: ASSET_A, use: "drop_in" },
      { ad_index: 0, asset_id: ASSET_B, use: "seed" }, // collides → rescued to next open box
    ]);
    expect(out[0].provided_image).toEqual({ asset_id: ASSET_A, use: "drop_in" });
    expect(out[1].provided_image).toEqual({ asset_id: ASSET_B, use: "seed" }); // rescued, use preserved
    expect(placed).toEqual([ASSET_A, ASSET_B]);
  });

  it("reports genuinely-unplaceable images (more images than boxes) instead of dropping", () => {
    const twoBoxes = [
      { ad_index: 0, provided_image: null },
      { ad_index: 1, provided_image: null },
    ];
    const { boxes: out, placed, unplaceable } = applyAssetMapping(twoBoxes, [
      { ad_index: 0, asset_id: ASSET_A, use: "drop_in" },
      { ad_index: 1, asset_id: ASSET_B, use: "seed" },
      { ad_index: 2, asset_id: ASSET_C, use: "like_this" }, // no box left
    ]);
    expect(out[0].provided_image.asset_id).toBe(ASSET_A);
    expect(out[1].provided_image.asset_id).toBe(ASSET_B);
    expect(placed).toEqual([ASSET_A, ASSET_B]);
    expect(unplaceable).toEqual([{ asset_id: ASSET_C, use: "like_this" }]);
  });

  it("ignores entries with no asset_id, keeps valid ones", () => {
    const { boxes: out, placed } = applyAssetMapping(boxes(), [
      { ad_index: 0, asset_id: null, use: "drop_in" },
      { ad_index: 1, asset_id: ASSET_A, use: "seed" },
    ]);
    expect(placed).toEqual([ASSET_A]);
    expect(out[1].provided_image).toEqual({ asset_id: ASSET_A, use: "seed" });
  });

  it("does not overwrite a box already bound (e.g. by the per-angle path)", () => {
    const pre = [
      { ad_index: 0, provided_image: { asset_id: ASSET_B, use: "drop_in" } },
      { ad_index: 1, provided_image: null },
    ];
    const { boxes: out } = applyAssetMapping(pre, [{ ad_index: 0, asset_id: ASSET_A, use: "seed" }]);
    expect(out[0].provided_image.asset_id).toBe(ASSET_B); // untouched
    expect(out[1].provided_image.asset_id).toBe(ASSET_A); // rescued to the open box
  });

  it("returns the input untouched (empty result sets) when mapping is empty", () => {
    const input = boxes();
    const r1 = applyAssetMapping(input, []);
    expect(r1.boxes).toBe(input);
    expect(r1.placed).toEqual([]);
    expect(r1.unplaceable).toEqual([]);
    expect(applyAssetMapping(input, undefined).boxes).toBe(input);
  });
});

describe("applyAssetMapping — videos are rejected, not bound", () => {
  it("never binds a video to a creative box", () => {
    // A creative box is a STATIC ad box: the Meta push builds link_data with an
    // image_hash and has no video path. Binding a video here meant the ad either
    // vanished at push time or uploaded video bytes to /adimages.
    const { boxes: out, placed, rejectedVideos } = applyAssetMapping(
      boxes(),
      [{ ad_index: 0, asset_id: ASSET_A, use: "drop_in" }],
      [ASSET_A],
    );
    expect(out[0].provided_image).toBeNull();
    expect(placed).toEqual([]);
    expect(rejectedVideos).toEqual([ASSET_A]);
  });

  it("the rescue pass does not re-home a rejected video onto an open box", () => {
    // The rescue pass is deliberately aggressive so a bad ad_index never loses
    // a user creative. That same eagerness would have rescued a video.
    const { boxes: out, rejectedVideos } = applyAssetMapping(
      boxes(),
      [{ ad_index: 99, asset_id: ASSET_A, use: "drop_in" }],
      [ASSET_A],
    );
    expect(out.every((b) => b.provided_image === null)).toBe(true);
    expect(rejectedVideos).toEqual([ASSET_A]);
  });

  it("binds the images and rejects only the video in a mixed mapping", () => {
    const { boxes: out, placed, rejectedVideos } = applyAssetMapping(
      boxes(),
      [
        { ad_index: 0, asset_id: ASSET_A, use: "drop_in" },
        { ad_index: 1, asset_id: ASSET_B, use: "drop_in" },
      ],
      [ASSET_B],
    );
    expect(out[0].provided_image).toEqual({ asset_id: ASSET_A, use: "drop_in" });
    expect(out[1].provided_image).toBeNull();
    expect(placed).toEqual([ASSET_A]);
    expect(rejectedVideos).toEqual([ASSET_B]);
  });

  it("is a no-op when no video ids are passed (back-compat)", () => {
    const { placed, rejectedVideos } = applyAssetMapping(boxes(), [
      { ad_index: 0, asset_id: ASSET_A, use: "drop_in" },
    ]);
    expect(placed).toEqual([ASSET_A]);
    expect(rejectedVideos).toEqual([]);
  });
});
