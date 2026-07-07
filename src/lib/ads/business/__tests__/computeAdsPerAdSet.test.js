import { describe, it, expect } from "vitest";
import { computeAdsPerAdSet, readableAdCeiling, clampDecidedAdCount, physicalAdCeiling } from "../computeAdsPerAdSet";

describe("computeAdsPerAdSet", () => {
  describe("budget ceiling — low-CPA (signal is abundant)", () => {
    // Low target CPA means conversions are plentiful; signal ceiling is
    // loose, so result == byBudget ceiling. Use $3 CPA (realistic for very
    // low-AOV DTC) — low enough that the signal ceiling exceeds byBudget at
    // every tier except the smallest-budget one.
    const cpa = 300;

    it("returns 3 for <$25/day", () => {
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 2000, targetCpaCents: cpa })).toBe(3);
    });
    it("returns 5 for $25–50/day", () => {
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 3000, targetCpaCents: cpa })).toBe(5);
    });
    it("returns 10 for $50–100/day", () => {
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 7500, targetCpaCents: cpa })).toBe(10);
    });
    it("returns 15 for $100–250/day", () => {
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 15000, targetCpaCents: cpa })).toBe(15);
    });
    it("returns 25 for $250–500/day", () => {
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 35000, targetCpaCents: cpa })).toBe(25);
    });
    it("returns 30 for $500+ (table cap)", () => {
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 100000, targetCpaCents: cpa })).toBe(30);
    });
  });

  describe("signal ceiling — high-CPA (conversions are scarce)", () => {
    it("B2B enterprise: $500/day + $280 CPA → floor 2 (signal says ~1)", () => {
      // monthlyConv = 500*30/280 = 53.6, /50 = 1 → max(2, 1) = 2
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 50000, targetCpaCents: 28000 })).toBe(2);
    });

    it("Mid-AOV SaaS: $500/day + $80 CPA → 3 ads (signal-limited, above floor)", () => {
      // monthlyConv = 500*30/80 = 187.5, /50 = 3 (signal ≥ floor, so 3)
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 50000, targetCpaCents: 8000 })).toBe(3);
    });

    it("Luxury: $100/day + $87.50 CPA → floor 2 (signal says 0)", () => {
      // monthlyConv = 100*30/87.50 = 34.3, /50 = 0 → floor 2
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 10000, targetCpaCents: 8750 })).toBe(2);
    });

    it("Mid-DTC $500/day + $17.50 CPA → signal limit applies", () => {
      // monthlyConv = 500*30/17.50 = 857, /50 = 17
      // byBudget=30, bySignal=17 → min(30, max(2, 17)) = 17
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 50000, targetCpaCents: 1750 })).toBe(17);
    });
  });

  describe("worked design-doc scenarios", () => {
    it("$20 t-shirt @ 40% margin, $100/day → 10 ads", () => {
      // target CPA = 2000 * 0.40 * 0.70 = 560 cents
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 10000, targetCpaCents: 560 })).toBe(10);
    });

    it("high-volume scale — $1000/day + $10 CPA → hits table cap 30", () => {
      // monthlyConv = 1000*30/10 = 3000, /50 = 60, capped at byBudget=30
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 100000, targetCpaCents: 1000 })).toBe(30);
    });
  });

  describe("composes with computeAdSetCount + splitDailyBudgetByCount", () => {
    // End-to-end scenario: $1500/day total (healthy DTC), $15 CPA, retention
    // justified → 2 ad sets. Prospecting gets $1125/day, retention gets $375.
    // Each sizes its ad count against its own spend + shared target CPA.
    it("2-ad-set split sizes each ad set's ads independently from its slice", async () => {
      const { splitDailyBudgetByCount } = await import("../computeAdSetCount");
      const targetCpa = 1500; // $15 — low enough that signal ceiling is loose

      const split = splitDailyBudgetByCount(150000, 2);
      const prospectingAds = computeAdsPerAdSet({
        dailyAdSetSpendCents: split.prospecting,  // 112500 ($1125)
        targetCpaCents: targetCpa,
      });
      const retentionAds = computeAdsPerAdSet({
        dailyAdSetSpendCents: split.retention,    // 37500 ($375)
        targetCpaCents: targetCpa,
      });

      // Prospecting $1125/day → byBudget tier $500+ = 30. bySignal = 45. min = 30.
      // Retention  $375/day  → byBudget tier $250-500 = 25. bySignal = 15. min = 15.
      expect(prospectingAds).toBe(30);
      expect(retentionAds).toBe(15);
    });
  });

  describe("strategist-decided count (chosenAdCount) — Blot owns it, bounded by PHYSICAL delivery", () => {
    it("honors the strategist's number when the budget can deliver it", () => {
      // $100/day → physical (budget-tier) ceiling = 15. Blot picks 3 → honored.
      expect(
        computeAdsPerAdSet({ dailyAdSetSpendCents: 10000, targetCpaCents: 1000, durationDays: 14, chosenAdCount: 3 }),
      ).toBe(3);
    });

    it("honors a directional count ABOVE the clean-read ceiling (breadth over a clean winner)", () => {
      // Clean-read ceiling is 5 (140 conv / 25), but $100/day physically delivers
      // ~15 ads — so Blot's 8 stands for a directional read, NOT clamped to 5.
      expect(
        computeAdsPerAdSet({ dailyAdSetSpendCents: 10000, targetCpaCents: 1000, durationDays: 14, chosenAdCount: 8 }),
      ).toBe(8);
    });

    it("clamps to physical delivery when Blot asks beyond what the budget can fund", () => {
      // $100/day physically delivers ~15 ads; Blot asks 20 → clamped to 15.
      expect(
        computeAdsPerAdSet({ dailyAdSetSpendCents: 10000, targetCpaCents: 1000, durationDays: 14, chosenAdCount: 20 }),
      ).toBe(15);
    });

    it("honors 2 ads on a thin budget for a directional read (the Ellie Pad case)", () => {
      // $100/day, ~$31 CPA → clean-read ~1, but 2 ads each deliver ~$50/day. Blot's
      // directional 2 must STAND, not clamp to 1 (the bug this fix closes).
      expect(
        computeAdsPerAdSet({ dailyAdSetSpendCents: 10000, targetCpaCents: 3111, durationDays: 14, chosenAdCount: 2 }),
      ).toBe(2);
    });

    it("honors a single ad — no forced minimum of 2 (the 1-vs-2 bug)", () => {
      expect(
        computeAdsPerAdSet({ dailyAdSetSpendCents: 2000, targetCpaCents: 4000, durationDays: 14, chosenAdCount: 1 }),
      ).toBe(1);
    });

    it("readableAdCeiling (the REFERENCE, not the clamp) matches the chat facts' 25/ad math", () => {
      expect(readableAdCeiling({ dailyAdSetSpendCents: 10000, targetCpaCents: 1000, durationDays: 14 })).toBe(5);
      expect(readableAdCeiling({ dailyAdSetSpendCents: 2000, targetCpaCents: 4000, durationDays: 14 })).toBe(1);
      expect(readableAdCeiling({ dailyAdSetSpendCents: 0, targetCpaCents: 1000 })).toBeNull();
    });

    it("physicalAdCeiling is the budget tier (null when spend unknown)", () => {
      expect(physicalAdCeiling(10000)).toBe(15); // $100/day tier
      expect(physicalAdCeiling(0)).toBeNull();
      expect(physicalAdCeiling(null)).toBeNull();
    });
  });

  describe("clampDecidedAdCount — the one clamp for a decided count", () => {
    it("honors a decided single ad — NO forced minimum of 2 (the 1-vs-2 bug)", () => {
      // proposePlanDocument's override used Math.max(2, ...) and clobbered a
      // legitimately-decided 1 back up to 2. This is the regression guard.
      expect(clampDecidedAdCount({ decided: 1, ceiling: 1 })).toBe(1);
    });

    it("honors the decided number when it fits the ceiling", () => {
      expect(clampDecidedAdCount({ decided: 3, ceiling: 5 })).toBe(3);
    });

    it("clamps down to the readable ceiling when Blot over-asks", () => {
      expect(clampDecidedAdCount({ decided: 8, ceiling: 5 })).toBe(5);
    });

    it("falls back to Meta's per-ad-set cap when the ceiling is unknown (null CPA)", () => {
      // max_ads_for_signal is null when CPA is unknown → cap at the platform max,
      // so the decided number passes through unclamped.
      expect(clampDecidedAdCount({ decided: 4, ceiling: null })).toBe(4);
    });

    it("returns null for a non-positive / missing decision (caller keeps its default)", () => {
      expect(clampDecidedAdCount({ decided: 0, ceiling: 5 })).toBeNull();
      expect(clampDecidedAdCount({ decided: undefined, ceiling: 5 })).toBeNull();
    });

    describe("provided-creative floor — user creatives override the readability ceiling", () => {
      it("lifts the count back up to the floor when readability would clamp below it", () => {
        // The reported bug: budget reads 1 ad, user provided 2 creatives → build 2.
        expect(clampDecidedAdCount({ decided: 2, ceiling: 1, floorAdCount: 2 })).toBe(2);
        // Even when Blot passed a low ad_count, the floor still wins.
        expect(clampDecidedAdCount({ decided: 1, ceiling: 1, floorAdCount: 2 })).toBe(2);
      });

      it("does not force ABOVE the decided count when readability is generous", () => {
        // Floor is a minimum, not a target — a decided 3 with floor 2 stays 3.
        expect(clampDecidedAdCount({ decided: 3, ceiling: 5, floorAdCount: 2 })).toBe(3);
      });

      it("never exceeds Meta's platform cap even with a large floor", () => {
        expect(clampDecidedAdCount({ decided: 2, ceiling: 1, floorAdCount: 999 })).toBe(50);
      });

      it("floor of 0 (no provided creatives) leaves behavior unchanged", () => {
        expect(clampDecidedAdCount({ decided: 3, ceiling: 1, floorAdCount: 0 })).toBe(1);
        expect(clampDecidedAdCount({ decided: 1, ceiling: 1, floorAdCount: 0 })).toBe(1);
      });
    });
  });

  describe("invalid inputs", () => {
    it("returns the floor (2) for zero / missing daily spend", () => {
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 0, targetCpaCents: 1500 })).toBe(2);
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: undefined, targetCpaCents: 1500 })).toBe(2);
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: -100, targetCpaCents: 1500 })).toBe(2);
    });

    it("falls back to byBudget when CPA is missing (signal ceiling becomes Infinity)", () => {
      // At $500/day, no CPA → byBudget=30 becomes the only ceiling
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 50000, targetCpaCents: undefined })).toBe(30);
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 50000, targetCpaCents: 0 })).toBe(30);
    });

    it("never returns less than 2 (hard validity floor — can't A/B test with one)", () => {
      // Tiny spend + high CPA: byBudget tier=3, bySignal=0 → floored to 2
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 500, targetCpaCents: 50000 })).toBe(2);
    });

    it("never returns more than 30 (table cap, preserves headroom under Meta's 50 max)", () => {
      // Huge spend + tiny CPA: byBudget=30, bySignal=large → 30
      expect(computeAdsPerAdSet({ dailyAdSetSpendCents: 1000000, targetCpaCents: 100 })).toBe(30);
    });
  });
});
