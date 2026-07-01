import { describe, it, expect } from "vitest";
import { computeTestSize } from "../computeTestSize";

describe("computeTestSize", () => {
  it("derives capacity from the user's own conversions, not per-ad dollars", () => {
    // $200/day × 14 days = $2800; at ~$40 cost per sale → 70 conversions.
    // 70 / 25-per-ad = 2 ads can each clear the read threshold.
    const r = computeTestSize({ dailyBudgetCents: 20000, projectedCpaCents: 4000, durationDays: 14 });
    expect(r.projected_conversions_total).toBe(70);
    expect(r.projected_conversions_per_week).toBe(35);
    expect(r.max_ads_for_signal).toBe(2);
  });

  it("a cheaper product at the same budget supports more ads", () => {
    // Same $200/day, but ~$10 cost per sale → 280 conversions → 11 ads of signal.
    const r = computeTestSize({ dailyBudgetCents: 20000, projectedCpaCents: 1000, durationDays: 14 });
    expect(r.projected_conversions_total).toBe(280);
    expect(r.max_ads_for_signal).toBe(11);
  });

  it("caps at Meta's platform limit of 50 ads per ad set", () => {
    const r = computeTestSize({ dailyBudgetCents: 500000, projectedCpaCents: 1000, durationDays: 30 });
    expect(r.max_ads_for_signal).toBe(50);
  });

  it("flags whether the budget clears the learning phase (~50/wk per ad set)", () => {
    expect(computeTestSize({ dailyBudgetCents: 20000, projectedCpaCents: 4000 }).clears_learning_phase).toBe(false);
    expect(computeTestSize({ dailyBudgetCents: 50000, projectedCpaCents: 1000 }).clears_learning_phase).toBe(true);
  });

  it("returns null capacity (not a fabricated number) when CPA is unknown", () => {
    const r = computeTestSize({ dailyBudgetCents: 20000, projectedCpaCents: 0 });
    expect(r.max_ads_for_signal).toBeNull();
    expect(r.affordable_clean_cells).toBeNull();
    expect(r.projected_conversions_total).toBe(0);
  });

  describe("affordable_clean_cells — Way A isolation floor", () => {
    it("is 0 when the budget can't fund even one clean isolated cell (sub-threshold)", () => {
      // $200/day, $40 CPA → 35 conversions/week < 50/week learning floor.
      const r = computeTestSize({ dailyBudgetCents: 20000, projectedCpaCents: 4000 });
      expect(r.projected_conversions_per_week).toBe(35);
      expect(r.clears_learning_phase).toBe(false);
      expect(r.affordable_clean_cells).toBe(0);
    });

    it("is 1 when the budget funds exactly one clean cell (consolidated only)", () => {
      // $500/day, $30 CPA → ~116/week → 2 cells. Drop to make it 1:
      // $400/day, $40 CPA → 70/week → floor(70/50) = 1.
      const r = computeTestSize({ dailyBudgetCents: 40000, projectedCpaCents: 4000 });
      expect(r.affordable_clean_cells).toBe(1);
    });

    it("rises with volume so big budgets can fund multiple isolated angle cells", () => {
      // $700/day, $30 CPA → 7*700/30 ≈ 163/week → floor(163/50) = 3 cells.
      const r = computeTestSize({ dailyBudgetCents: 70000, projectedCpaCents: 3000 });
      expect(r.affordable_clean_cells).toBe(3);
    });
  });
});
