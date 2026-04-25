import { describe, it, expect } from "vitest";
import { computeAdaptiveCooldownHours } from "../scalingDecisionPlaybook";

describe("computeAdaptiveCooldownHours", () => {
  describe("guardrails", () => {
    it("clamps to 24h floor on high-volume, low-variance, small-change", () => {
      const r = computeAdaptiveCooldownHours({
        dailyConversions: 100,
        cpaVariancePct: 10,
        increasePct: 10,
        inLearning: false,
      });
      expect(r.hours).toBe(24);
      expect(r.reason).toBe("clamped_to_floor");
    });

    it("clamps to 168h (7d) ceiling on low-volume, high-variance, big-change", () => {
      const r = computeAdaptiveCooldownHours({
        dailyConversions: 2,
        cpaVariancePct: 60,
        increasePct: 80,
        inLearning: false,
      });
      expect(r.hours).toBe(168);
      expect(r.reason).toBe("clamped_to_ceiling");
    });
  });

  describe("volume effect (more events → shorter cooldown)", () => {
    it("high volume campaign needs less time", () => {
      const r = computeAdaptiveCooldownHours({
        dailyConversions: 50,
        cpaVariancePct: 25,
        increasePct: 10,
        inLearning: false,
      });
      // Math: cv=0.25, d=0.6, n=16/0.36=44, days=44/50=0.88, hours≈21
      // Clamped to 24h floor
      expect(r.hours).toBe(24);
    });

    it("low volume campaign needs more time", () => {
      const r = computeAdaptiveCooldownHours({
        dailyConversions: 5,
        cpaVariancePct: 25,
        increasePct: 10,
        inLearning: false,
      });
      // Math: n=44, days=44/5=8.8, hours=211 → clamped to 168
      expect(r.hours).toBe(168);
    });

    it("middle volume lands between floor and ceiling", () => {
      const r = computeAdaptiveCooldownHours({
        dailyConversions: 20,
        cpaVariancePct: 25,
        increasePct: 15,
        inLearning: false,
      });
      // Math: n=44, days=44/20=2.2, hours=52.8 → rounded, no change overlay
      expect(r.hours).toBeGreaterThan(24);
      expect(r.hours).toBeLessThan(168);
      expect(r.reason).toBe("computed");
    });
  });

  describe("variance effect (noisy signal → longer cooldown)", () => {
    it("high variance extends the cooldown", () => {
      const r = computeAdaptiveCooldownHours({
        dailyConversions: 20,
        cpaVariancePct: 50,
        increasePct: 10,
        inLearning: false,
      });
      const lowVariance = computeAdaptiveCooldownHours({
        dailyConversions: 20,
        cpaVariancePct: 10,
        increasePct: 10,
        inLearning: false,
      });
      expect(r.hours).toBeGreaterThan(lowVariance.hours);
    });

    it("very stable campaign settles faster", () => {
      const r = computeAdaptiveCooldownHours({
        dailyConversions: 30,
        cpaVariancePct: 5,
        increasePct: 10,
        inLearning: false,
      });
      // With low CV, 20-event floor drives n; days = 20/30 = 0.67, hours = 16 → clamp to 24
      expect(r.hours).toBe(24);
    });
  });

  describe("change-size overlay", () => {
    it("+20% change adds 12h", () => {
      const baseline = computeAdaptiveCooldownHours({
        dailyConversions: 20,
        cpaVariancePct: 25,
        increasePct: 10,
        inLearning: false,
      });
      const bigger = computeAdaptiveCooldownHours({
        dailyConversions: 20,
        cpaVariancePct: 25,
        increasePct: 20,
        inLearning: false,
      });
      // Same stats cooldown, +12h overlay
      expect(bigger.hours - baseline.hours).toBe(12);
    });

    it("+50% change adds 24h", () => {
      const baseline = computeAdaptiveCooldownHours({
        dailyConversions: 20,
        cpaVariancePct: 25,
        increasePct: 10,
        inLearning: false,
      });
      const big = computeAdaptiveCooldownHours({
        dailyConversions: 20,
        cpaVariancePct: 25,
        increasePct: 50,
        inLearning: false,
      });
      expect(big.hours - baseline.hours).toBe(24);
    });
  });

  describe("learning phase override", () => {
    it("forces at least 96h (4 days) when in learning", () => {
      const r = computeAdaptiveCooldownHours({
        dailyConversions: 100,
        cpaVariancePct: 10,
        increasePct: 5,
        inLearning: true,
      });
      expect(r.hours).toBe(96);
      expect(r.reason).toBe("learning_phase_minimum");
    });

    it("lets naturally-longer cooldowns pass through in learning", () => {
      const r = computeAdaptiveCooldownHours({
        dailyConversions: 3,
        cpaVariancePct: 45,
        increasePct: 30,
        inLearning: true,
      });
      // Stats math + overlay would push past 96h
      expect(r.hours).toBeGreaterThanOrEqual(96);
    });
  });

  describe("insufficient signal fallback", () => {
    it("defaults to 72h when dailyConversions is null", () => {
      const r = computeAdaptiveCooldownHours({
        dailyConversions: null,
        cpaVariancePct: 25,
        increasePct: 10,
      });
      expect(r.hours).toBe(72);
      expect(r.reason).toBe("insufficient_signal_default");
    });

    it("defaults to 96h during learning when signal missing", () => {
      const r = computeAdaptiveCooldownHours({
        dailyConversions: null,
        cpaVariancePct: null,
        increasePct: 10,
        inLearning: true,
      });
      expect(r.hours).toBe(96);
      expect(r.reason).toBe("insufficient_signal_learning");
    });

    it("defaults when both metrics missing", () => {
      const r = computeAdaptiveCooldownHours({});
      expect(r.hours).toBe(72);
    });
  });

  describe("realistic campaign profiles", () => {
    it("healthy ecommerce: high volume + stable + small change → 24h floor", () => {
      const r = computeAdaptiveCooldownHours({
        dailyConversions: 80,
        cpaVariancePct: 12,
        increasePct: 15,
        inLearning: false,
      });
      expect(r.hours).toBe(24);
    });

    it("lead gen mid-volume: moderate noise, 15% scale → sub-3-day window", () => {
      const r = computeAdaptiveCooldownHours({
        dailyConversions: 25,
        cpaVariancePct: 22,
        increasePct: 15,
        inLearning: false,
      });
      expect(r.hours).toBeLessThanOrEqual(72);
      expect(r.hours).toBeGreaterThanOrEqual(24);
    });

    it("low-volume niche: 3 conv/day, 30% variance → long cooldown", () => {
      const r = computeAdaptiveCooldownHours({
        dailyConversions: 3,
        cpaVariancePct: 30,
        increasePct: 15,
        inLearning: false,
      });
      expect(r.hours).toBeGreaterThan(120);
    });
  });

  describe("reason field integrity", () => {
    it("reason is always set to a known value", () => {
      const validReasons = new Set([
        "computed",
        "clamped_to_floor",
        "clamped_to_ceiling",
        "learning_phase_minimum",
        "insufficient_signal_default",
        "insufficient_signal_learning",
      ]);
      const samples = [
        { dailyConversions: 100, cpaVariancePct: 10, increasePct: 5 },
        { dailyConversions: 2, cpaVariancePct: 60, increasePct: 80 },
        { dailyConversions: 20, cpaVariancePct: 25, increasePct: 15 },
        { dailyConversions: null, cpaVariancePct: null },
        { dailyConversions: 50, cpaVariancePct: 15, increasePct: 5, inLearning: true },
      ];
      for (const s of samples) {
        const r = computeAdaptiveCooldownHours(s);
        expect(validReasons.has(r.reason)).toBe(true);
      }
    });
  });
});
