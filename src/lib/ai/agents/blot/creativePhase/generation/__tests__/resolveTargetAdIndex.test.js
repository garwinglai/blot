import { describe, it, expect } from "vitest";
import { resolveTargetAdIndex } from "../resolveTargetAdIndex";

// A box that derives to "complete" (angle + asset + cta + copy all filled).
function completeBox(ad_index, label) {
  return {
    ad_index,
    angle: { label },
    asset_id: "asset-uuid",
    cta: "Shop now",
    copy: {
      primary_texts: [{ text: "Buy it", length: 6 }],
      headlines: [{ text: "Great deal", length: 10 }],
      descriptions: [],
    },
  };
}

// An open box: seeded with an angle only → derives to "in_progress".
function openBox(ad_index, label) {
  return { ad_index, angle: label ? { label } : null, asset_id: null, cta: null, copy: null };
}

describe("resolveTargetAdIndex", () => {
  it("returns null for an empty or missing draft", () => {
    expect(resolveTargetAdIndex([])).toBeNull();
    expect(resolveTargetAdIndex(null)).toBeNull();
    expect(resolveTargetAdIndex(undefined)).toBeNull();
  });

  it("honors an explicit/focused ad_index when that box exists — even if complete (refine)", () => {
    const creatives = [completeBox(0, "Speed"), openBox(1, "Comfort")];
    expect(resolveTargetAdIndex(creatives, { adIndex: 0 })).toBe(0);
    expect(resolveTargetAdIndex(creatives, { adIndex: 1 })).toBe(1);
  });

  it("ignores a focused index that does not exist and falls through to the next open box", () => {
    const creatives = [completeBox(0, "Speed"), openBox(1, "Comfort")];
    expect(resolveTargetAdIndex(creatives, { adIndex: 99 })).toBe(1);
  });

  it("prefers the first open box matching the angle label", () => {
    const creatives = [openBox(0, "Speed"), openBox(1, "Comfort")];
    expect(resolveTargetAdIndex(creatives, { angle: { label: "Comfort" } })).toBe(1);
  });

  it("falls back to the first open box when no angle matches", () => {
    const creatives = [completeBox(0, "Speed"), openBox(1, "Comfort")];
    expect(resolveTargetAdIndex(creatives, {})).toBe(1);
  });

  it("returns null when every box is complete and none is focused (no silent overwrite)", () => {
    const creatives = [completeBox(0, "Speed"), completeBox(1, "Comfort")];
    expect(resolveTargetAdIndex(creatives, {})).toBeNull();
  });
});
