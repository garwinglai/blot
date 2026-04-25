import { describe, it, expect } from "vitest";
import {
  computeAdSetCount,
  splitDailyBudgetByCount,
  AdSetCountReason,
} from "../computeAdSetCount";

// A scenario that clears all five gates — used as the baseline to verify
// each gate independently when we perturb one variable at a time.
//
// Notes:
// - Gate 2 (cohort size): MIN_COHORT_SIZE is 1000.
// - Gate 4 (match quality veto): match_rate must be >= 0.40 IF match_count
//   is known. Passing baseline supplies a 50% match rate (1500/3000).
// - Gate 5 (budget): at $25 CPA, minPerAdSet ≈ $179/day. Retention gets 25%
//   of daily, so daily ≥ $716 is required. $1,000/day leaves headroom.
const PASSING = {
  cohortRepeatRate: 0.40,    // above 0.25
  cohortSize: 3000,          // above 1000
  cohortMatchCount: 1500,    // 1500/3000 = 50% match rate — clears the veto
  dailyBudgetCents: 100000,  // $1,000/day
  targetCpaCents: 2500,      // $25 CPA (minPerAdSet ≈ $179 → both clear)
};

describe("computeAdSetCount", () => {
  describe("happy path — all gates pass", () => {
    it("returns 2 ad sets with retention_justified reason", () => {
      const r = computeAdSetCount(PASSING);
      expect(r.count).toBe(2);
      expect(r.retentionEligible).toBe(true);
      expect(r.reason).toBe(AdSetCountReason.RETENTION_JUSTIFIED);
    });
  });

  describe("gate 1 — no cohort", () => {
    it("returns 1 with no_cohort for size 0", () => {
      const r = computeAdSetCount({ ...PASSING, cohortSize: 0 });
      expect(r.count).toBe(1);
      expect(r.reason).toBe(AdSetCountReason.NO_COHORT);
    });
    it("returns 1 with no_cohort for missing size", () => {
      const r = computeAdSetCount({ ...PASSING, cohortSize: undefined });
      expect(r.reason).toBe(AdSetCountReason.NO_COHORT);
    });
  });

  describe("gate 2 — small cohort", () => {
    it("returns 1 with small_cohort for cohortSize just under 1000", () => {
      const r = computeAdSetCount({ ...PASSING, cohortSize: 999, cohortMatchCount: 500 });
      expect(r.count).toBe(1);
      expect(r.reason).toBe(AdSetCountReason.SMALL_COHORT);
    });
    it("passes gate 2 at exactly 1000", () => {
      // With cohortMatchCount = 500 (50% of 1000), the quality veto passes.
      const r = computeAdSetCount({ ...PASSING, cohortSize: 1000, cohortMatchCount: 500 });
      expect(r.count).toBe(2);
      expect(r.reason).toBe(AdSetCountReason.RETENTION_JUSTIFIED);
    });
  });

  describe("gate 3 — low repeat rate", () => {
    it("returns 1 with low_repeat_rate at 0.24", () => {
      const r = computeAdSetCount({ ...PASSING, cohortRepeatRate: 0.24 });
      expect(r.count).toBe(1);
      expect(r.reason).toBe(AdSetCountReason.LOW_REPEAT_RATE);
    });
    it("passes gate 3 at exactly 0.25", () => {
      const r = computeAdSetCount({ ...PASSING, cohortRepeatRate: 0.25 });
      expect(r.count).toBe(2);
    });
    it("returns 1 with low_repeat_rate when missing", () => {
      const r = computeAdSetCount({ ...PASSING, cohortRepeatRate: undefined });
      expect(r.reason).toBe(AdSetCountReason.LOW_REPEAT_RATE);
    });
  });

  describe("gate 4 — quality veto (match rate)", () => {
    it("vetos retention when match rate is 39% (below 40% threshold)", () => {
      // 1169 / 3000 = 0.3897 — just under the veto
      const r = computeAdSetCount({ ...PASSING, cohortMatchCount: 1169 });
      expect(r.count).toBe(1);
      expect(r.reason).toBe(AdSetCountReason.LOW_MATCH_QUALITY);
    });

    it("passes veto at exactly 40% match rate", () => {
      // 1200 / 3000 = 0.40 exactly
      const r = computeAdSetCount({ ...PASSING, cohortMatchCount: 1200 });
      expect(r.count).toBe(2);
      expect(r.reason).toBe(AdSetCountReason.RETENTION_JUSTIFIED);
    });

    it("does NOT apply veto when match count is unknown (null) — plan stays stable at intake", () => {
      const r = computeAdSetCount({ ...PASSING, cohortMatchCount: null });
      expect(r.count).toBe(2);
      expect(r.reason).toBe(AdSetCountReason.RETENTION_JUSTIFIED);
    });

    it("does NOT apply veto when match count is zero/unresolved (treated as unknown)", () => {
      const r = computeAdSetCount({ ...PASSING, cohortMatchCount: 0 });
      expect(r.count).toBe(2);
      expect(r.reason).toBe(AdSetCountReason.RETENTION_JUSTIFIED);
    });

    it("vetos retention when match rate is catastrophically low (e.g. 10% — invalid/stale list)", () => {
      const r = computeAdSetCount({ ...PASSING, cohortMatchCount: 300 });  // 10%
      expect(r.count).toBe(1);
      expect(r.reason).toBe(AdSetCountReason.LOW_MATCH_QUALITY);
    });
  });

  describe("gate 5 — budget insufficient", () => {
    it("returns 1 when budget can't cover both ad sets through learning", () => {
      // $25 CPA → minPerAdSet ≈ $179/day. Daily $100/day × 25% retention
      // split = $25/day for retention, well below the $179 threshold.
      const r = computeAdSetCount({ ...PASSING, dailyBudgetCents: 10000 });
      expect(r.count).toBe(1);
      expect(r.reason).toBe(AdSetCountReason.BUDGET_INSUFFICIENT);
    });

    it("returns 1 when target CPA is missing (can't compute learning floor)", () => {
      const r = computeAdSetCount({ ...PASSING, targetCpaCents: 0 });
      expect(r.reason).toBe(AdSetCountReason.BUDGET_INSUFFICIENT);
    });

    it("returns 1 when daily budget is missing", () => {
      const r = computeAdSetCount({ ...PASSING, dailyBudgetCents: 0 });
      expect(r.reason).toBe(AdSetCountReason.BUDGET_INSUFFICIENT);
    });

    it("high CPA makes budget insufficient even at $500/day", () => {
      // B2B: $280 CPA → min $2000/day. Retention gets 25% of 50000 = $125 < $2000
      const r = computeAdSetCount({
        ...PASSING,
        dailyBudgetCents: 50000,
        targetCpaCents: 28000,
      });
      expect(r.count).toBe(1);
      expect(r.reason).toBe(AdSetCountReason.BUDGET_INSUFFICIENT);
    });
  });

  describe("gate order", () => {
    it("reports the first failing gate (no_cohort beats everything downstream)", () => {
      const r = computeAdSetCount({
        cohortSize: 0,
        cohortRepeatRate: 0.1,
        cohortMatchCount: 50,
        dailyBudgetCents: 100,
        targetCpaCents: 1,
      });
      expect(r.reason).toBe(AdSetCountReason.NO_COHORT);
    });

    it("small_cohort reported before low_repeat_rate", () => {
      const r = computeAdSetCount({
        ...PASSING,
        cohortSize: 500,          // fails gate 2 (now < 1000)
        cohortRepeatRate: 0.1,    // would also fail gate 3
      });
      expect(r.reason).toBe(AdSetCountReason.SMALL_COHORT);
    });
  });
});

describe("splitDailyBudgetByCount", () => {
  it("gives prospecting 100% when count is 1", () => {
    expect(splitDailyBudgetByCount(10000, 1)).toEqual({ prospecting: 10000, retention: 0 });
  });

  it("splits 75/25 when count is 2", () => {
    const r = splitDailyBudgetByCount(10000, 2);
    expect(r.retention).toBe(2500);       // 25%
    expect(r.prospecting).toBe(7500);     // 75%
    expect(r.prospecting + r.retention).toBe(10000);  // exactly sums
  });

  it("handles non-round splits without drift (retention rounded, prospecting gets remainder)", () => {
    const r = splitDailyBudgetByCount(10003, 2);
    expect(r.retention).toBe(Math.round(10003 * 0.25));
    expect(r.prospecting + r.retention).toBe(10003);
  });

  it("returns zeros for zero or invalid budget", () => {
    expect(splitDailyBudgetByCount(0, 2)).toEqual({ prospecting: 0, retention: 0 });
    expect(splitDailyBudgetByCount(undefined, 1)).toEqual({ prospecting: 0, retention: 0 });
  });
});
