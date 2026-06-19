import { describe, it, expect } from "vitest";
import { aspectRatioLabel, aspectToCss, CREATIVE_ASPECTS } from "../aspectRatio";

describe("aspectRatioLabel", () => {
  it("snaps exact canonical dimensions to their label", () => {
    expect(aspectRatioLabel(1024, 1024)).toBe("1:1");
    expect(aspectRatioLabel(1024, 1280)).toBe("4:5");
    expect(aspectRatioLabel(1080, 1920)).toBe("9:16");
    expect(aspectRatioLabel(1920, 1080)).toBe("16:9");
  });

  it("absorbs small renderer drift within tolerance", () => {
    // 1080x1349 is ~0.4% off a true 4:5 — still 4:5.
    expect(aspectRatioLabel(1080, 1349)).toBe("4:5");
    // 1080x1350 is exactly 4:5.
    expect(aspectRatioLabel(1080, 1350)).toBe("4:5");
  });

  it("returns 'custom' when nothing canonical is close", () => {
    expect(aspectRatioLabel(1000, 700)).toBe("custom"); // ~1.43, between 3:2 and 4:3
  });

  it("returns null for missing or invalid dimensions", () => {
    expect(aspectRatioLabel(null, 100)).toBeNull();
    expect(aspectRatioLabel(100, 0)).toBeNull();
    expect(aspectRatioLabel(-5, 5)).toBeNull();
    expect(aspectRatioLabel(undefined, undefined)).toBeNull();
  });
});

describe("aspectToCss", () => {
  it("maps creative aspects to CSS ratio strings", () => {
    expect(aspectToCss("1:1")).toBe("1 / 1");
    expect(aspectToCss("4:5")).toBe("4 / 5");
    expect(aspectToCss("9:16")).toBe("9 / 16");
  });

  it("falls back to square for unknown labels", () => {
    expect(aspectToCss("custom")).toBe("1 / 1");
    expect(aspectToCss(undefined)).toBe("1 / 1");
  });
});

describe("CREATIVE_ASPECTS", () => {
  it("is the three generated shapes in display order", () => {
    expect(CREATIVE_ASPECTS).toEqual(["1:1", "4:5", "9:16"]);
  });
});
