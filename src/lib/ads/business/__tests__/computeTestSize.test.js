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
    expect(r.projected_conversions_total).toBe(0);
  });
});
