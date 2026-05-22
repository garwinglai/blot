import { describe, it, expect } from "vitest";
import {
  planLearningPhasePassthrough,
  LEARNING_PHASE_CONSTANTS,
} from "../planLearningPhasePassthrough";

describe("planLearningPhasePassthrough", () => {
  describe("learning floor math", () => {
    it("computes ceil(50 × CPA / 7) for one ad set", () => {
      // CPA $80 → ceil(50 × 8000 / 7) = ceil(57142.857) = 57143 cents/day
      const r = planLearningPhasePassthrough({
        totalCashCents: 500000, // $5,000 monthly
        projectedCpaCents: 8000, // $80 CPA
        adSetCount: 1,
      });
      expect(r.learning_floor_daily_cents).toBe(57143);
      expect(r.learning_week_cost_cents).toBe(57143 * 7);
      expect(r.projected_cpa_cents).toBe(8000);
      expect(r.ad_set_count).toBe(1);
    });

    it("scales daily floor linearly with ad set count", () => {
      const onePerCpa = planLearningPhasePassthrough({
        totalCashCents: 1000000,
        projectedCpaCents: 5000,
        adSetCount: 1,
      });
      const twoPerCpa = planLearningPhasePassthrough({
        totalCashCents: 1000000,
        projectedCpaCents: 5000,
        adSetCount: 2,
      });
      expect(twoPerCpa.learning_floor_daily_cents).toBe(
        onePerCpa.learning_floor_daily_cents * 2,
      );
    });

    it("ceils per-ad-set then multiplies — never under-budgets", () => {
      // CPA $14 → 50 × 1400 / 7 = exactly 10000 (no ceil needed). At 3 ad
      // sets, total daily = 30000.
      const r = planLearningPhasePassthrough({
        totalCashCents: 999999,
        projectedCpaCents: 1400,
        adSetCount: 3,
      });
      expect(r.learning_floor_daily_cents).toBe(30000);
    });
  });

  describe("clears_learning_phase + runway", () => {
    it("flags clears_learning_phase=true when cash buys exactly 7 days", () => {
      // CPA $50 → floor = ceil(50 × 5000 / 7) = 35715 cents/day
      // 7-day cost = 250005 cents. Pass exactly that.
      const r = planLearningPhasePassthrough({
        totalCashCents: 35715 * 7,
        projectedCpaCents: 5000,
        adSetCount: 1,
      });
      expect(r.runway_days_at_floor).toBe(7);
      expect(r.clears_learning_phase).toBe(true);
      expect(r.events_projected_in_7_days).toBe(50);
    });

    it("flags clears_learning_phase=false when cash buys < 7 days at floor", () => {
      // Floor = 57143 cents/day at $80 CPA. 6 days = 342858 cents.
      const r = planLearningPhasePassthrough({
        totalCashCents: 57143 * 6,
        projectedCpaCents: 8000,
        adSetCount: 1,
      });
      expect(r.runway_days_at_floor).toBe(6);
      expect(r.clears_learning_phase).toBe(false);
      expect(r.events_projected_in_7_days).toBe(43); // round(6/7 × 50)
    });

    it("pro-rates events linearly when below the learning window", () => {
      // 3.5-day runway at floor → 25 projected events.
      // Floor = ceil(50 × 10000 / 7) = 71429 cents/day.
      // 3 days of cash = 214287 → runway_days_at_floor = 3 (floor).
      const r = planLearningPhasePassthrough({
        totalCashCents: 71429 * 3,
        projectedCpaCents: 10000,
        adSetCount: 1,
      });
      expect(r.runway_days_at_floor).toBe(3);
      expect(r.events_projected_in_7_days).toBe(21); // round(3/7 × 50)
    });

    it("floors runway days — partial days don't count", () => {
      // Cash that buys 5.9 days at floor → reports 5 days, not 6.
      const floor = 10000; // $100/day floor (chosen for clean math)
      const r = planLearningPhasePassthrough({
        totalCashCents: Math.floor(5.9 * floor),
        projectedCpaCents: 1400, // 50 × 1400 / 7 = exactly 10000
        adSetCount: 1,
      });
      expect(r.runway_days_at_floor).toBe(5);
    });
  });

  describe("input validation", () => {
    it("returns null when totalCashCents is missing or <= 0", () => {
      expect(
        planLearningPhasePassthrough({
          totalCashCents: 0,
          projectedCpaCents: 5000,
        }),
      ).toBeNull();
      expect(
        planLearningPhasePassthrough({
          totalCashCents: -100,
          projectedCpaCents: 5000,
        }),
      ).toBeNull();
      expect(
        planLearningPhasePassthrough({
          totalCashCents: null,
          projectedCpaCents: 5000,
        }),
      ).toBeNull();
    });

    it("returns null when projectedCpaCents is missing or <= 0", () => {
      expect(
        planLearningPhasePassthrough({
          totalCashCents: 100000,
          projectedCpaCents: 0,
        }),
      ).toBeNull();
      expect(
        planLearningPhasePassthrough({
          totalCashCents: 100000,
          projectedCpaCents: null,
        }),
      ).toBeNull();
    });

    it("defaults adSetCount to 1 when omitted, and treats 0/negative as 1", () => {
      const expected = planLearningPhasePassthrough({
        totalCashCents: 100000,
        projectedCpaCents: 5000,
        adSetCount: 1,
      });
      expect(
        planLearningPhasePassthrough({
          totalCashCents: 100000,
          projectedCpaCents: 5000,
        }).learning_floor_daily_cents,
      ).toBe(expected.learning_floor_daily_cents);
      expect(
        planLearningPhasePassthrough({
          totalCashCents: 100000,
          projectedCpaCents: 5000,
          adSetCount: 0,
        }).ad_set_count,
      ).toBe(1);
      expect(
        planLearningPhasePassthrough({
          totalCashCents: 100000,
          projectedCpaCents: 5000,
          adSetCount: -5,
        }).ad_set_count,
      ).toBe(1);
    });
  });

  describe("Collection Snowboard: Liquid case study", () => {
    it("$5,000 monthly at projected $80 CPA buys ~8 days at learning floor", () => {
      // The case that motivated this primitive. User states "$5,000/month"
      // → totalCash = $5,000. Funnel projects $80 CPA on a $750 snowboard.
      // Learning floor = ceil(50 × 8000 / 7) = 57143 cents/day.
      // Runway = floor(500000 / 57143) = 8 days. Clears learning phase.
      const r = planLearningPhasePassthrough({
        totalCashCents: 500000,
        projectedCpaCents: 8000,
        adSetCount: 1,
      });
      expect(r.learning_floor_daily_cents).toBe(57143);
      expect(r.runway_days_at_floor).toBe(8);
      expect(r.clears_learning_phase).toBe(true);
      expect(r.events_projected_in_7_days).toBe(50);
    });

    it("$5,000 monthly at the naive $167/day pace does NOT clear learning", () => {
      // The current (wrong) framing. $5,000 / 30 = $167/day. At $80 CPA,
      // 50 events would take 50 × 80 / 167 ≈ 24 days — well past Meta's
      // 7-day window. Caller can model this by passing cash = $167 × 7
      // = $1,169 (one stated-week of runway) to see what events that buys.
      const r = planLearningPhasePassthrough({
        totalCashCents: 116900, // $1,169 (one week at user-stated $167/day)
        projectedCpaCents: 8000,
        adSetCount: 1,
      });
      // At the learning floor ($571/day), $1,169 buys only ~2 days.
      expect(r.runway_days_at_floor).toBe(2);
      expect(r.clears_learning_phase).toBe(false);
    });
  });

  describe("exported constants", () => {
    it("exposes 50 events / 7 days as the Meta-source threshold", () => {
      expect(LEARNING_PHASE_CONSTANTS.EVENTS_THRESHOLD).toBe(50);
      expect(LEARNING_PHASE_CONSTANTS.WINDOW_DAYS).toBe(7);
    });
  });
});
