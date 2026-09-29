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
    expect(g.goal.realistic).toMatchObject({ cost_per_result_cents: 5000, roas: 1.18 });
    expect(g.expected.roas).toBe(0.84);
    expect(g.side_check).toMatchObject({ break_even_per_result_cents: 4425, break_even_roas: 1.33 });
  });

  /**
   * Blot at $118 LTV, 75% margin, a quarter of leads paying: a lead is worth $22.12, under the
   * $50 good end of what the market has shown. Both are true, so both travel: the goal aims at
   * break-even and the market's good end rides along as the realistic goal.
   */
  it("aims a lead's goal at break-even once the owner's close rate prices it, keeping the realistic goal", () => {
    const g = computePlanGoal({ objective: "LEADS", priced: bench({ break_even_per_result_cents: 2212, value_per_result_source: "owner_close_rate" }), dailyBudgetCents: 15000, durationDays: 30 });
    expect(g.side_check).toEqual({ break_even_per_result_cents: 2212, value_source: "owner_close_rate" });
    expect(g.goal).toMatchObject({ cost_per_result_cents: 2212, basis: "break_even" });
    expect(g.goal.realistic).toMatchObject({ cost_per_result_cents: 5000, basis: "category_estimate", results_over_window: 90 });
  });

  it("carries no realistic goal when the market's good end already clears break-even", () => {
    const g = computePlanGoal({ objective: "LEADS", priced: bench({ break_even_per_result_cents: 9000 }) });
    expect(g.goal.cost_per_result_cents).toBe(5000);
    expect(g.goal.realistic).toBeNull();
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
    // An attention objective has no conversion to match, so no past lead cost becomes its goal.
    expect(bestProvenCost([past()], "TRAFFIC")).toBeNull();
  });
});

describe("computePlanGoal on traffic", () => {
  it("expects the market's cost per visit and aims at its good end, with no profit line", () => {
    const g = computePlanGoal({
      objective: "TRAFFIC",
      priced: { projected: { cents: 80, range: { low: 55, mid: 80, high: 120 }, source: "category_research" }, break_even_per_sale_cents: 4425, break_even_per_result_cents: null },
      dailyBudgetCents: 5000, durationDays: 30,
    });
    expect(g.expected).toMatchObject({ cost_per_result_cents: 80, results_over_window: 1875 });
    expect(g.goal).toMatchObject({ cost_per_result_cents: 55, results_over_window: 2727, basis: "category_estimate", realistic: null });
    // A visit is not a sale: the product's sale break-even never caps a traffic goal.
    expect(g.side_check).toBeNull();
  });
});

describe("computePlanGoal on awareness and engagement", () => {
  const attention = (range) => ({ projected: { cents: range.mid, range, source: "category_research" }, break_even_per_sale_cents: 4425, break_even_per_result_cents: null });

  it("prices awareness per 1,000 people reached and counts the people", () => {
    const g = computePlanGoal({ objective: "AWARENESS", priced: attention({ low: 800, mid: 1000, high: 1400 }), dailyBudgetCents: 5000, durationDays: 30 });
    // $1,500 at $10 per 1,000 people is 150,000 people.
    expect(g.expected).toMatchObject({ cost_per_result_cents: 1000, results_over_window: 150000 });
    expect(g.goal).toMatchObject({ cost_per_result_cents: 800, results_over_window: 187500, realistic: null });
    expect(g.side_check).toBeNull();
  });

  it("keeps a penny cost to a hundredth of a cent, so rounding never moves the goal", () => {
    const g = computePlanGoal({ objective: "ENGAGEMENT", priced: attention({ low: 3.4, mid: 3.6, high: 5.61234 }), dailyBudgetCents: 5000, durationDays: 30 });
    expect(g.goal.cost_per_result_cents).toBe(3.4);
    expect(g.expected).toMatchObject({ cost_per_result_cents: 3.6, range: { low: 3.4, high: 5.61 } });
  });

  it("expects the market's cost per engagement and aims at its good end", () => {
    const g = computePlanGoal({ objective: "ENGAGEMENT", priced: attention({ low: 3, mid: 5, high: 9 }), dailyBudgetCents: 5000, durationDays: 30 });
    expect(g.expected).toMatchObject({ cost_per_result_cents: 5, results_over_window: 30000 });
    expect(g.goal).toMatchObject({ cost_per_result_cents: 3, results_over_window: 50000, realistic: null });
  });
});
