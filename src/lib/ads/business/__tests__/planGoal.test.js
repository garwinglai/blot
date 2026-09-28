import { describe, it, expect } from "vitest";
import { computePlanGoal, bestProvenCost } from "../planGoal";

const bench = (over = {}) => ({
  projected: { cents: 7000, range: { low: 5000, mid: 7000, high: 9000 }, source: "category_research" },
  revenue_per_order_cents: 5900, break_even_per_sale_cents: 4425, break_even_per_result_cents: null,
  ...over,
});
const past = (over = {}) => ({ role: "full", event_type: "lead", conversions: 30, cost_per_result_cents: 4200, killed_in_learning: false, product_match: "confirmed", ...over });

describe("computePlanGoal", () => {
  it("expects the market price and aims at the good end of the benchmark range", () => {
    const g = computePlanGoal({ objective: "LEADS", priced: bench(), dailyBudgetCents: 5000, durationDays: 30 });
    expect(g.expected).toMatchObject({ cost_per_result_cents: 7000, results_over_window: 21, basis: "category_estimate" });
    expect(g.goal).toMatchObject({ cost_per_result_cents: 5000, results_over_window: 30, basis: "category_estimate" });
    expect(g.goal.why).toContain("$50.00 to $90.00");
    // No close rate or lead value from the owner: nothing to side check, and nothing guessed.
    expect(g.side_check).toBeNull();
  });

  it("aims at the best past campaign like this one, over the benchmark", () => {
    const g = computePlanGoal({ objective: "LEADS", priced: bench(), pastUsed: [past(), past({ cost_per_result_cents: 3800 })] });
    expect(g.goal).toMatchObject({ cost_per_result_cents: 3800, basis: "past_campaigns" });
  });

  it("keeps a benchmark range for the goal when history set the expected cost", () => {
    const g = computePlanGoal({ objective: "LEADS", priced: bench({ projected: { cents: 6000, range: null, benchmark_range: { low: 5000, high: 9000 }, source: "own_history" } }) });
    expect(g.expected).toMatchObject({ cost_per_result_cents: 6000, basis: "past_campaigns" });
    expect(g.goal.cost_per_result_cents).toBe(5000);
  });

  it("never aims worse than it expects", () => {
    const g = computePlanGoal({ objective: "LEADS", priced: bench({ projected: { cents: 4000, range: null, source: "owner_reported" } }), pastUsed: [past({ cost_per_result_cents: 4800 })] });
    expect(g.goal).toMatchObject({ cost_per_result_cents: 4000, basis: "owner_stated" });
  });

  it("holds a sales goal under break-even, so the goal always makes money", () => {
    const g = computePlanGoal({ objective: "SALES", priced: bench() });
    // The good end ($50) is over the $44.25 a sale can cost at 75% margin.
    expect(g.goal).toMatchObject({ cost_per_result_cents: 4425, basis: "break_even", roas: 1.33 });
    expect(g.expected.roas).toBe(0.84);
    expect(g.side_check).toMatchObject({ break_even_per_result_cents: 4425, break_even_roas: 1.33 });
  });

  it("side checks a lead only on what the owner said a lead is worth", () => {
    const g = computePlanGoal({ objective: "LEADS", priced: bench({ break_even_per_result_cents: 2212, value_per_result_source: "owner_close_rate" }) });
    expect(g.side_check).toEqual({ break_even_per_result_cents: 2212, value_source: "owner_close_rate" });
    // A side check is never the bar.
    expect(g.goal.cost_per_result_cents).toBe(5000);
  });

  it("takes the owner's own goal as the bar, even an unprofitable one", () => {
    const g = computePlanGoal({ objective: "SALES", priced: bench(), ownerGoalCents: 6000 });
    expect(g.goal).toMatchObject({ cost_per_result_cents: 6000, basis: "owner_stated" });
    expect(g.expected.cost_per_result_cents).toBe(7000);
  });

  it("returns nothing when nothing priced a result", () => {
    expect(computePlanGoal({ objective: "TRAFFIC", priced: { priced: false } })).toBeNull();
  });
});

describe("bestProvenCost", () => {
  it("takes one campaign's own figure, never an average, and only a readable one of this kind", () => {
    expect(bestProvenCost([past({ cost_per_result_cents: 3000 }), past({ cost_per_result_cents: 5000 })], "LEADS")).toBe(3000);
    expect(bestProvenCost([past({ role: "cpm_only", cost_per_result_cents: 1000 })], "LEADS")).toBeNull();
    expect(bestProvenCost([past({ event_type: "purchase" })], "LEADS")).toBeNull();
    expect(bestProvenCost([past({ conversions: 4 })], "LEADS")).toBeNull();
    expect(bestProvenCost([past({ killed_in_learning: true })], "LEADS")).toBeNull();
    expect(bestProvenCost([past({ product_match: "different_product" })], "LEADS")).toBeNull();
  });
});
