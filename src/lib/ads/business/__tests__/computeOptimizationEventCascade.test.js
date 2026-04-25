import { describe, it, expect } from "vitest";
import {
  computeOptimizationEvent,
  OptimizationEvent,
} from "../computeOptimizationEventCascade";

describe("computeOptimizationEvent", () => {
  describe("PURCHASE tier", () => {
    it("picks PURCHASE when projected weekly purchases >= 50", () => {
      // daily $500, target CPA $15 → weekly purchases = 500*7/15 = ~233
      const r = computeOptimizationEvent(50000, 1500);
      expect(r).toBe(OptimizationEvent.PURCHASE);
    });

    it("picks PURCHASE at exactly 50 weekly purchases", () => {
      // weekly = daily*7/cpa → for 50: daily*7 = 50*cpa → daily = 50*cpa/7
      // cpa=700 ($7) → daily = 5000 ($50/day). weekly = 50 exactly.
      const r = computeOptimizationEvent(5000, 700);
      expect(r).toBe(OptimizationEvent.PURCHASE);
    });
  });

  describe("ADD_TO_CART tier (4:1 ratio)", () => {
    it("picks ADD_TO_CART when purchases < 50 but ATC >= 50", () => {
      // daily $100, target CPA $20 → weekly purchases = 35, ATC = 140
      const r = computeOptimizationEvent(10000, 2000);
      expect(r).toBe(OptimizationEvent.ADD_TO_CART);
    });
  });

  describe("VIEW_CONTENT tier (16:1 ratio)", () => {
    it("picks VIEW_CONTENT when ATC < 50 but VC >= 50", () => {
      // daily $50, target CPA $25 → weekly = 14 purchases, ATC = 56
      // Wait — ATC=56 >= 50 → ADD_TO_CART. Need lower.
      // daily $30, target CPA $25 → weekly = 8.4 purchases, ATC = 33.6, VC = 134
      const r = computeOptimizationEvent(3000, 2500);
      expect(r).toBe(OptimizationEvent.VIEW_CONTENT);
    });

    it("picks VIEW_CONTENT for mid-AOV DTC with small budget", () => {
      // $75 AOV, 40% margin, 30% buffer → CPA = 21. Daily $25.
      // weekly purchases = 8.3, ATC = 33.3 (< 50), VC = 133 (≥ 50) → VC
      const r = computeOptimizationEvent(2500, 2100);
      expect(r).toBe(OptimizationEvent.VIEW_CONTENT);
    });
  });

  describe("LINK_CLICK fallback", () => {
    it("falls back to LINK_CLICK when even VC can't reach 50", () => {
      // daily $10, target CPA $200 → purchases = 0.35, VC = 5.6
      const r = computeOptimizationEvent(1000, 20000);
      expect(r).toBe(OptimizationEvent.LINK_CLICK);
    });

    it("falls back for missing / zero daily budget", () => {
      expect(computeOptimizationEvent(0, 1500)).toBe(OptimizationEvent.LINK_CLICK);
      expect(computeOptimizationEvent(undefined, 1500)).toBe(OptimizationEvent.LINK_CLICK);
    });

    it("falls back for missing / zero target CPA", () => {
      expect(computeOptimizationEvent(50000, 0)).toBe(OptimizationEvent.LINK_CLICK);
      expect(computeOptimizationEvent(50000, null)).toBe(OptimizationEvent.LINK_CLICK);
    });

    it("falls back for non-numeric inputs", () => {
      expect(computeOptimizationEvent("abc", 1500)).toBe(OptimizationEvent.LINK_CLICK);
      expect(computeOptimizationEvent(50000, "xyz")).toBe(OptimizationEvent.LINK_CLICK);
    });
  });

  describe("tier boundaries", () => {
    it("cascade is monotonic — higher CPA at same budget can only downgrade tier", () => {
      const daily = 10000;
      const tiers = [500, 2000, 10000, 50000].map((cpa) =>
        computeOptimizationEvent(daily, cpa)
      );
      // Should never upgrade: PURCHASE → ADD_TO_CART → VIEW_CONTENT → LINK_CLICK
      const order = {
        [OptimizationEvent.PURCHASE]: 0,
        [OptimizationEvent.ADD_TO_CART]: 1,
        [OptimizationEvent.VIEW_CONTENT]: 2,
        [OptimizationEvent.LINK_CLICK]: 3,
      };
      for (let i = 1; i < tiers.length; i++) {
        expect(order[tiers[i]]).toBeGreaterThanOrEqual(order[tiers[i - 1]]);
      }
    });
  });
});
