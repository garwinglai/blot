import { describe, it, expect } from "vitest";
import { readPlanGoal } from "../readPlanGoal";

/**
 * Shapes and numbers are taken from three REAL plans, not invented: the sales plan
 * 0121f5c0 (Merino Wool Runner), the leads plan 01c06d32 (Blot trial signups) and the
 * traffic plan 3d6b92ef. Fixtures have twice passed through bugs that only a real plan
 * exposed (see project_analysis_audit_2026_09, step 2b), so these carry the real keys.
 */
const salesPlan = {
  objective: "SALES",
  daily_budget_cents: 30000,
  schedule: { duration_days: 14 },
  hypothesis: {
    projected_outcomes: {
      plan_level: { total_spend_cents: 420000, sales_low: 74, sales_high: 121 },
      projected_cpa_range_cents: { low: 3465, mid: 3676, high: 5653 },
      per_sale: { value_per_result_cents: 9800, break_even_cpa_cents: 5390, verdict: "tight" },
    },
  },
  commitment: {
    goal_cost_per_result_cents: 3676,
    goal_cost_basis: "category_estimate",
    break_even_per_result_cents: 5390,
    expected_results_over_window: 114,
    test: { compares: "angles", sides_compared: 3, results_to_call: 25, results_per_side_expected: 38 },
  },
};

const leadsPlan = {
  objective: "LEADS",
  daily_budget_cents: 5000,
  schedule: { duration_days: 30 },
  hypothesis: {
    projected_outcomes: {
      result_basis: "lead",
      plan_level: { total_spend_cents: 150000, sales_low: 9, sales_high: 24 },
      projected_cpa_range_cents: { low: 6050, mid: 9412, high: 15126 },
      per_sale: { value_per_result_cents: 4720, verdict: "underwater" },
    },
  },
  commitment: {
    goal_cost_per_result_cents: 9412,
    goal_cost_basis: "category_estimate",
    break_even_per_result_cents: 3540,
    expected_results_over_window: 15,
  },
};

describe("readPlanGoal", () => {
  it("shows a sales plan the profit it actually projects", () => {
    const g = readPlanGoal(salesPlan);
    expect(g.kind).toBe("profit");
    expect(g.resultNoun).toBe("sale");
    // 114 sales x $53.90 kept = $6,144.60, less $4,200 of ads.
    expect(g.net).toEqual({ cents: 194460, profitable: true });
    expect(g.flow.find((r) => r.key === "revenue").valueCents).toBe(1117200);
    expect(g.flow.find((r) => r.key === "net").label).toBe("Your profit, after ads");
    expect(g.perResultNetCents).toBe(1714);
  });

  /**
   * ⚠️ THE ONE THE CURRENT PANEL HIDES. This plan's headline reads "Expected results 9 to
   * 24 leads" today, on a campaign its own numbers say loses about $969.
   */
  it("says a leads plan loses money, and uses ONE expected-results number", () => {
    const g = readPlanGoal(leadsPlan);
    expect(g.resultNoun).toBe("lead");
    expect(g.expectedResults).toBe(15);
    // NOT 9 or 24 — plan_level carries a rival pair and must never become the headline.
    expect(g.expectedResults).not.toBe(leadsPlan.hypothesis.projected_outcomes.plan_level.sales_low);
    // 15 signups x $35.40 kept = $531, less $1,500 of ads.
    expect(g.net).toEqual({ cents: -96900, profitable: false });
    expect(g.flow.find((r) => r.key === "net")).toMatchObject({ label: "You lose", negative: true, valueCents: 96900 });
    expect(g.overBreakEvenMultiple).toBe(2.66);
    expect(g.perResultNetCents).toBe(-5872);
  });

  /**
   * The verdict and the bars come off the same two numbers, so they cannot disagree —
   * that is the point of deriving the flow rather than re-multiplying price by margin.
   *
   * ⚠️ THE BOUNDARY IS FUZZY BY ONE RESULT, AND THAT IS HONEST. You cannot buy a fraction
   * of a sale, so the count is floored — which at a goal a cent under break-even throws
   * away up to one whole result's worth of profit and tips a hairline winner into a small
   * loss. Anyone comparing this against a `per_sale.verdict` of "tight" should expect them
   * to disagree in that last cent; the verdict is continuous and a campaign is not.
   */
  it("turns on whether the goal clears break-even, give or take one result", () => {
    const goal = (cents) => readPlanGoal({ ...salesPlan, commitment: { ...salesPlan.commitment, goal_cost_per_result_cents: cents } });
    expect(goal(3676).net.profitable).toBe(true);
    expect(goal(5000).net.profitable).toBe(true);
    expect(goal(5500).net.profitable).toBe(false);
    expect(goal(8000).net.profitable).toBe(false);
    // Within one result of the line it can fall either way, and never by much.
    expect(Math.abs(goal(5390).net.cents)).toBeLessThan(salesPlan.commitment.break_even_per_result_cents);
  });

  /**
   * ⚠️ A TRAFFIC PLAN HAS NO SALE, SO IT HAS NO PROFIT ANSWER. Rendering one would mean
   * inventing what a visit is worth. The live traffic plan 3d6b92ef carries no commitment
   * at all, so this is also the shape with the goal missing.
   */
  it("answers volume, not profit, on an upper-funnel plan", () => {
    const g = readPlanGoal({
      objective: "TRAFFIC",
      daily_budget_cents: 5000,
      schedule: { duration_days: 14 },
      hypothesis: { projected_outcomes: { projected_cpa_range_cents: { low: 120, mid: 260, high: 400 } } },
    });
    expect(g.kind).toBe("volume");
    expect(g.profitIsUnanswerable).toBe(true);
    expect(g.resultNounPlural).toBe("visits");
    expect(g).not.toHaveProperty("net");
    // $700 at $4.00 a visit is 175; at $1.20 it is 583. Cheapest cost buys the most.
    expect(g.volume).toEqual({ fewest: 175, middle: 269, most: 583 });
  });

  it("reads a legacy objective spelling the same as a modern one", () => {
    // Live rows carry LEADS, OUTCOME_LEADS, SALES, Sales and null. All five reach here.
    expect(readPlanGoal({ ...leadsPlan, objective: "OUTCOME_LEADS" }).kind).toBe("profit");
    expect(readPlanGoal({ ...salesPlan, objective: "Sales" }).kind).toBe("profit");
    expect(readPlanGoal({ ...leadsPlan, objective: "LEAD_GENERATION" }).kind).toBe("profit");
    expect(readPlanGoal({ objective: "LINK_CLICKS", daily_budget_cents: 5000, schedule: { duration_days: 14 } }).kind).toBe("volume");
  });

  it("reports what is missing instead of drawing a zero", () => {
    const g = readPlanGoal({ ...leadsPlan, commitment: null, hypothesis: { projected_outcomes: {} } });
    expect(g.net).toBeNull();
    expect(g.missing).toContain("what_a_result_is_worth");
    expect(g.flow.every((r) => r.valueCents !== 0)).toBe(true);
    expect(readPlanGoal(null)).toBeNull();
  });
});
