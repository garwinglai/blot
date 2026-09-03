import { describe, it, expect } from "vitest";
import { SWEEP_KEYWORDS } from "../sweepKeywords";

describe("SWEEP_KEYWORDS", () => {
  it("has no duplicates — a repeat is a wasted paid call for zero new rows", () => {
    expect(new Set(SWEEP_KEYWORDS).size).toBe(SWEEP_KEYWORDS.length);
  });

  it("is weighted toward product, which is what the list is for", () => {
    // 37 product terms ahead of 9 service terms, by request.
    expect(SWEEP_KEYWORDS.length).toBeGreaterThan(50);
    expect(SWEEP_KEYWORDS.indexOf("scalp serum")).toBe(0);
  });

  it("keeps the best-measured keyword first, since the sweep stops at target", () => {
    // Order IS the quality control: the sweep never reaches the tail if the
    // target is met, so the highest-scoring terms must lead.
    expect(SWEEP_KEYWORDS.slice(0, 5)).toEqual([
      "scalp serum", "creatine gummies", "self tanner", "magnesium glycinate", "cat scratcher",
    ]);
  });

  it("has dropped every keyword measured below 60% ICP fit", () => {
    // These returned Amazon, SHEIN and Walmart. Re-adding one needs re-measuring.
    for (const dead of [
      "weight loss", "protein powder", "vitamins", "skincare serum",
      "toddler shoes", "acne patches", "hot sauce", "massage gun",
    ]) expect(SWEEP_KEYWORDS).not.toContain(dead);
  });

  it("is all lowercase and trimmed, so the same term cannot appear twice", () => {
    for (const k of SWEEP_KEYWORDS) {
      expect(k).toBe(k.toLowerCase().trim());
      expect(k.length).toBeGreaterThan(2);
    }
  });
});
