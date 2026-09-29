import { describe, it, expect } from "vitest";
import { readPlanNumbers } from "../readPlanNumbers";

// Blot at $150 a day for 30 days: $4,500 over the window.
const plan = (commitment) => ({
  objective: "OUTCOME_LEADS", daily_budget_cents: 15000, schedule: { duration_days: 30 },
  commitment: { goal_cost_per_result_cents: 5000, test: {}, ...commitment },
});

describe("readPlanNumbers", () => {
  it("shows the expected cost as the market's range, and the results the budget buys across it", () => {
    const n = readPlanNumbers(plan({ expected_cost_per_result_cents: 7000, expected_range: { low: 5000, high: 9250 } }));
    expect(n).toMatchObject({ unit: { noun: "lead", plural: "leads", short: "lead" }, window_days: 30 });
    expect(n.expected).toEqual({ cost: { low: 5000, high: 9250 }, results: { low: 48, high: 90 } });
  });

  it("shows the goal as that or better when it is within what the market has shown", () => {
    const n = readPlanNumbers(plan({ expected_cost_per_result_cents: 7000 }));
    expect(n.goal).toMatchObject({ cost: { low: 5000, high: 5000 }, results: { low: 90, high: 90 }, or_better: true, break_even_cents: null });
  });

  it("runs the goal from the realistic goal down to break-even when break-even is below the market", () => {
    const n = readPlanNumbers(plan({ goal_cost_per_result_cents: 2212, goal_realistic: { cost_per_result_cents: 5000 } }));
    expect(n.goal).toMatchObject({ cost: { low: 2212, high: 5000 }, results: { low: 90, high: 203 }, or_better: false, break_even_cents: 2212, realistic_cents: 5000 });
  });

  it("follows the current budget: a budget change moves the counts, never the costs", () => {
    const n = readPlanNumbers({ ...plan({ expected_cost_per_result_cents: 7000 }), daily_budget_cents: 5000 });
    expect(n.expected).toEqual({ cost: { low: 7000, high: 7000 }, results: { low: 21, high: 21 } });
    expect(n.goal.cost.low).toBe(5000);
  });

  it("counts awareness in people reached, a cost buying a thousand of them", () => {
    // $4,500 at $8 to $12 per 1,000 people reached.
    const n = readPlanNumbers({
      objective: "OUTCOME_AWARENESS", daily_budget_cents: 15000, schedule: { duration_days: 30 },
      commitment: { goal_cost_per_result_cents: 800, expected_cost_per_result_cents: 1000, expected_range: { low: 800, high: 1200 }, test: {} },
    });
    expect(n.unit).toEqual({ noun: "1,000 people reached", plural: "people reached", short: "1k people" });
    expect(n.expected.results).toEqual({ low: 375000, high: 562500 });
    expect(n.goal.results.high).toBe(562500);
  });

  it("names traffic and engagement results for what they are", () => {
    const at = (objective) => readPlanNumbers({ ...plan({}), objective }).unit.plural;
    expect(at("OUTCOME_TRAFFIC")).toBe("visits");
    expect(at("OUTCOME_ENGAGEMENT")).toBe("engagements");
  });

  it("is null on a plan with no goal", () => {
    expect(readPlanNumbers({ objective: "OUTCOME_LEADS" })).toBeNull();
  });
});
