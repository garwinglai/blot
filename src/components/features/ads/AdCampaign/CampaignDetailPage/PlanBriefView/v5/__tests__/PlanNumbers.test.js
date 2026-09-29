import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PlanNumbers from "../PlanNumbers";

const plan = (commitment, over = {}) => ({
  objective: "OUTCOME_LEADS", daily_budget_cents: 15000, schedule: { duration_days: 30 },
  commitment: { goal_cost_per_result_cents: 5000, test: {}, ...commitment }, ...over,
});
const text = (pd) => renderToStaticMarkup(createElement(PlanNumbers, { planData: pd })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("PlanNumbers", () => {
  it("shows the expected range and the goal as that or better, with the estimate caveat", () => {
    const t = text(plan({ expected_cost_per_result_cents: 7000, expected_range: { low: 5000, high: 9250 } }));
    expect(t).toContain("Expected · 30 days");
    expect(t).toContain("48–90 leads");
    expect(t).toContain("$50–$93/lead");
    expect(t).toContain("Goal 90+ leads ≤$50/lead");
    expect(t).toContain("Estimates from benchmarks and past campaigns. Only real results are dependable.");
    expect(t).not.toContain("Break-even");
  });

  it("runs the goal from the realistic goal to break-even, and names both", () => {
    const t = text(plan({ goal_cost_per_result_cents: 2212, goal_realistic: { cost_per_result_cents: 5000 }, expected_cost_per_result_cents: 7000 }));
    expect(t).toContain("90–203 leads");
    expect(t).toContain("$22–$50/lead");
    expect(t).toContain("Break-even is $22/lead. The best the market has shown is $50.");
  });

  it("adds money back per $1 on a sales goal", () => {
    expect(text(plan({ goal_roas: 1.33 }, { objective: "OUTCOME_SALES" }))).toContain("≤$50/sale · $1.33+ per $1");
  });

  it("shows pennies at two decimals like Ads Manager, never rounded to $0 or $1", () => {
    const traffic = text(plan({ goal_cost_per_result_cents: 55, expected_cost_per_result_cents: 80, expected_range: { low: 55, high: 120 } }, { objective: "OUTCOME_TRAFFIC" }));
    expect(traffic).toContain("$0.55–$1.20/visit");
    expect(traffic).toContain("≤$0.55/visit");
    const engagement = text(plan({ goal_cost_per_result_cents: 3.4, expected_cost_per_result_cents: 3.6 }, { objective: "OUTCOME_ENGAGEMENT" }));
    expect(engagement).toContain("$0.04/engagement");
    expect(engagement).toContain("≤$0.03/engagement");
    expect(engagement).toContain("132k+ engagements");
  });

  it("shortens big counts the common way: 1.8k, 18k, 491k, 1.5m", () => {
    const t = text(plan({ goal_cost_per_result_cents: 800, expected_cost_per_result_cents: 1000, expected_range: { low: 800, high: 1200 } }, { objective: "OUTCOME_AWARENESS" }));
    expect(t).toContain("375k–563k people reached");
    expect(t).toContain("563k+ people reached");
  });

  it("says there are no numbers yet when nothing priced the campaign, and never invents one", () => {
    const t = text({ objective: "OUTCOME_ENGAGEMENT", unpriced: true });
    expect(t).toContain("no expected cost or goal");
    expect(t).not.toMatch(/\$\d/);
  });

  it("renders nothing on a plan with no goal, and no em dashes or semicolons anywhere", () => {
    expect(text({ objective: "OUTCOME_LEADS" }).trim()).toBe("");
    const t = text(plan({ expected_cost_per_result_cents: 7000 }));
    expect(t).not.toMatch(/—|;/);
  });
});
