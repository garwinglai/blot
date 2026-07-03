import { describe, it, expect } from "vitest";
import { applyAssetMapping } from "../seedCohort";

const ASSET_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ASSET_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

function boxes() {
  return [
    { ad_index: 0, provided_image: null },
    { ad_index: 1, provided_image: null },
    { ad_index: 2, provided_image: null },
  ];
}

describe("applyAssetMapping — bind user images onto boxes by ad_index", () => {
  it("sets provided_image {asset_id, use} on the matching box", () => {
    const out = applyAssetMapping(boxes(), [
      { ad_index: 1, asset_id: ASSET_A, use: "drop_in", reasoning: "finished ad" },
    ]);
    expect(out[0].provided_image).toBeNull();
    expect(out[1].provided_image).toEqual({ asset_id: ASSET_A, use: "drop_in" });
    expect(out[2].provided_image).toBeNull();
  });

  it("carries each distinct use through (drop_in / like_this / seed)", () => {
    const out = applyAssetMapping(boxes(), [
      { ad_index: 0, asset_id: ASSET_A, use: "like_this", reasoning: "" },
      { ad_index: 2, asset_id: ASSET_B, use: "seed", reasoning: "" },
    ]);
    expect(out[0].provided_image).toEqual({ asset_id: ASSET_A, use: "like_this" });
    expect(out[2].provided_image).toEqual({ asset_id: ASSET_B, use: "seed" });
  });

  it("defaults missing use to drop_in", () => {
    const out = applyAssetMapping(boxes(), [{ ad_index: 0, asset_id: ASSET_A, reasoning: "" }]);
    expect(out[0].provided_image).toEqual({ asset_id: ASSET_A, use: "drop_in" });
  });

  it("ignores entries with no asset_id or a non-integer ad_index", () => {
    const out = applyAssetMapping(boxes(), [
      { ad_index: 0, asset_id: null, use: "drop_in" },
      { ad_index: 1.5, asset_id: ASSET_A, use: "drop_in" },
    ]);
    expect(out.every((b) => b.provided_image === null)).toBe(true);
  });

  it("ignores an ad_index that matches no box (best-effort, no throw)", () => {
    const out = applyAssetMapping(boxes(), [{ ad_index: 9, asset_id: ASSET_A, use: "drop_in" }]);
    expect(out.every((b) => b.provided_image === null)).toBe(true);
  });

  it("returns the input untouched when mapping is empty", () => {
    const input = boxes();
    expect(applyAssetMapping(input, [])).toBe(input);
    expect(applyAssetMapping(input, undefined)).toBe(input);
  });
});
