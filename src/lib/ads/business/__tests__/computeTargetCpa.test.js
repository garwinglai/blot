import { describe, it, expect } from "vitest";
import { computeTargetCpa } from "../computeTargetCpa";

describe("computeTargetCpa", () => {
  describe("formula", () => {
    it("defaults to 30% buffer", () => {
      // $50 AOV × 50% margin = $25 gross margin × 0.70 = $17.50
      const r = computeTargetCpa(5000, 50);
      expect(r).toBe(1750);
    });

    it("honors explicit buffer", () => {
      // $100 AOV × 40% margin = $40 gross × 0.80 = $32
      const r = computeTargetCpa(10000, 40, 0.20);
      expect(r).toBe(3200);
    });

    it("zero buffer returns full gross margin (break-even cap)", () => {
      // $20 AOV × 60% margin × 1.0 = $12.00
      const r = computeTargetCpa(2000, 60, 0);
      expect(r).toBe(1200);
    });

    it("floors to integer cents (conservative — never over-spend)", () => {
      // $9.99 AOV × 33% margin × 0.70 = 230.63... → floor to 230
      const r = computeTargetCpa(999, 33, 0.30);
      expect(r).toBe(230);
    });

    it("matches the luxury-product example from design doc", () => {
      // $250 AOV × 50% margin × 0.70 = $87.50
      const r = computeTargetCpa(25000, 50);
      expect(r).toBe(8750);
    });

    it("matches the B2B software example from design doc", () => {
      // $500 AOV × 80% margin × 0.70 = $280
      const r = computeTargetCpa(50000, 80);
      expect(r).toBe(28000);
    });
  });

  describe("invalid inputs", () => {
    it("returns 0 for missing aov", () => {
      expect(computeTargetCpa(undefined, 50)).toBe(0);
      expect(computeTargetCpa(null, 50)).toBe(0);
      expect(computeTargetCpa(0, 50)).toBe(0);
    });

    it("returns 0 for negative aov", () => {
      expect(computeTargetCpa(-1000, 50)).toBe(0);
    });

    it("returns 0 for missing margin", () => {
      expect(computeTargetCpa(5000, undefined)).toBe(0);
      expect(computeTargetCpa(5000, 0)).toBe(0);
    });

    it("returns 0 for negative margin", () => {
      expect(computeTargetCpa(5000, -20)).toBe(0);
    });

    it("returns 0 for out-of-range buffer", () => {
      expect(computeTargetCpa(5000, 50, -0.1)).toBe(0);
      expect(computeTargetCpa(5000, 50, 1)).toBe(0);
      expect(computeTargetCpa(5000, 50, 1.5)).toBe(0);
    });

    it("returns 0 for non-numeric inputs", () => {
      expect(computeTargetCpa("abc", 50)).toBe(0);
      expect(computeTargetCpa(5000, "xyz")).toBe(0);
    });
  });
});
