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

  it("binds a REFERENCE entry that has a url but no asset_id", () => {
    // A Research reference ad has no `assets` row on purpose, so it arrives with
    // a server-resolved url instead of an id. Filtering on asset_id alone is
    // what used to drop it — the box built in 'generate' mode and the user got
    // an ad with no relationship to the one they pointed at.
    const REF_URL = "https://store.co/u1/references/serena.jpg?token=x";
    const { boxes: out, placed, unplaceable } = applyAssetMapping(boxes(), [
      { ad_index: 1, asset_id: null, url: REF_URL, use: "replicate", reasoning: "copy this ad" },
    ]);
    expect(out[1].provided_image).toEqual({ asset_id: null, use: "replicate", url: REF_URL });
    expect(placed).toEqual([REF_URL]);
    expect(unplaceable).toEqual([]);
  });

  it("RESCUES a reference entry with a bad ad_index instead of dropping it", () => {
    const REF_URL = "https://store.co/u1/references/serena.jpg?token=x";
    const { boxes: out, placed } = applyAssetMapping(boxes(), [
      { ad_index: 42, asset_id: null, url: REF_URL, use: "replicate" },
    ]);
    expect(out[0].provided_image).toEqual({ asset_id: null, use: "replicate", url: REF_URL });
    expect(placed).toEqual([REF_URL]);
  });

  it("mixes a library asset and a reference in one mapping", () => {
    const REF_URL = "https://store.co/u1/references/serena.jpg?token=x";
    const { boxes: out } = applyAssetMapping(boxes(), [
      { ad_index: 0, asset_id: ASSET_A, use: "drop_in" },
      { ad_index: 1, asset_id: null, url: REF_URL, use: "replicate" },
    ]);
    expect(out[0].provided_image).toEqual({ asset_id: ASSET_A, use: "drop_in" });
    expect(out[1].provided_image).toEqual({ asset_id: null, use: "replicate", url: REF_URL });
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
    expect(unplaceable).toEqual([{ asset_id: ASSET_C, url: null, use: "like_this" }]);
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

describe("applyAssetMapping — videos bind as drop-in", () => {
  it("binds a video to a creative box (the push now has a video path)", () => {
    const { boxes: out, placed, rejectedVideos } = applyAssetMapping(
      boxes(),
      [{ ad_index: 0, asset_id: ASSET_A, use: "drop_in" }],
      [ASSET_A],
    );
    expect(out[0].provided_image).toEqual({ asset_id: ASSET_A, use: "drop_in" });
    expect(placed).toEqual([ASSET_A]);
    expect(rejectedVideos).toEqual([]);
  });

  it("forces use=drop_in for a video even when a different use is hinted", () => {
    // You can't seed or recreate a clip through the image models, so a video
    // always runs as-is regardless of the mapping's `use`.
    const { boxes: out } = applyAssetMapping(
      boxes(),
      [{ ad_index: 0, asset_id: ASSET_A, use: "seed" }],
      [ASSET_A],
    );
    expect(out[0].provided_image).toEqual({ asset_id: ASSET_A, use: "drop_in" });
  });

  it("the rescue pass re-homes a video with a bad ad_index onto an open box", () => {
    const { boxes: out, placed } = applyAssetMapping(
      boxes(),
      [{ ad_index: 99, asset_id: ASSET_A, use: "drop_in" }],
      [ASSET_A],
    );
    expect(out[0].provided_image).toEqual({ asset_id: ASSET_A, use: "drop_in" });
    expect(placed).toEqual([ASSET_A]);
  });

  it("binds both an image (seed) and a video (drop_in) in a mixed mapping", () => {
    const { boxes: out, placed, rejectedVideos } = applyAssetMapping(
      boxes(),
      [
        { ad_index: 0, asset_id: ASSET_A, use: "seed" },
        { ad_index: 1, asset_id: ASSET_B, use: "drop_in" },
      ],
      [ASSET_B],
    );
    expect(out[0].provided_image).toEqual({ asset_id: ASSET_A, use: "seed" });
    expect(out[1].provided_image).toEqual({ asset_id: ASSET_B, use: "drop_in" });
    expect(placed).toEqual([ASSET_A, ASSET_B]);
    expect(rejectedVideos).toEqual([]);
  });

  it("is a no-op when no video ids are passed (back-compat)", () => {
    const { placed, rejectedVideos } = applyAssetMapping(boxes(), [
      { ad_index: 0, asset_id: ASSET_A, use: "drop_in" },
    ]);
    expect(placed).toEqual([ASSET_A]);
    expect(rejectedVideos).toEqual([]);
  });
});
