import { describe, it, expect } from "vitest";
import { computeSpendAllocation } from "../mathHelpers";

describe("computeSpendAllocation — total budget split against the learning floor", () => {
  it("flags a total that can't run the floor for the 7-day learning window", () => {
    // The $2,000 / $469-floor case: 4.3 days at floor — below the 7-day window,
    // so no duration clears learning (raise budget or seed the pixel).
    const out = computeSpendAllocation({ totalBudgetCents: 200000, floorDailyCents: 46900 });
    expect(out.days_at_floor).toBe(4.3);
    expect(out.learning_window_days).toBe(7);
    expect(out.clears_learning_window).toBe(false);
    // $469 × 7 = $3,283 is what it would take to clear the window at the floor.
    expect(out.total_to_clear_learning_cents).toBe(328300);
  });

  it("clears the window when the total funds the floor for 7+ days", () => {
    // $5,000 at a $469 floor = 10.7 days — clears the 7-day learning window.
    const out = computeSpendAllocation({ totalBudgetCents: 500000, floorDailyCents: 46900 });
    expect(out.days_at_floor).toBe(10.7);
    expect(out.clears_learning_window).toBe(true);
  });

  it("honors a custom learning window", () => {
    const out = computeSpendAllocation({ totalBudgetCents: 200000, floorDailyCents: 20000, learningDays: 14 });
    expect(out.days_at_floor).toBe(10); // 10 days
    expect(out.clears_learning_window).toBe(false); // < 14
  });

  it("returns null on missing or non-positive inputs (no fabricated math)", () => {
    expect(computeSpendAllocation({ totalBudgetCents: 0, floorDailyCents: 46900 })).toBeNull();
    expect(computeSpendAllocation({ totalBudgetCents: 200000, floorDailyCents: 0 })).toBeNull();
    expect(computeSpendAllocation({})).toBeNull();
  });
});
