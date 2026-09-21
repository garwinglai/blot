import { describe, it, expect } from "vitest";
import { planDailyCents } from "../budget";

// The prod row that showed "$1,500/day" on a $50/day plan: budget_cents carries
// the 30-day total while budget_period still reads "daily".
const dailyPlan = {
  budget_cents: 150000,
  budget_period: "daily",
  daily_budget_cents: 5000,
  schedule: { duration_days: 30 },
};

describe("planDailyCents", () => {
  it("trusts daily_budget_cents over budget_cents on a daily plan", () => {
    expect(planDailyCents(dailyPlan)).toBe(5000);
  });

  it("agrees with the plan's own budget_display", () => {
    expect(planDailyCents(dailyPlan) * 30).toBe(dailyPlan.budget_cents);
  });

  it("still divides a lifetime budget across the run", () => {
    expect(planDailyCents({
      budget_cents: 140000, budget_period: "lifetime", schedule: { duration_days: 14 },
    })).toBe(10000);
  });

  it("converts weekly and monthly", () => {
    expect(planDailyCents({ budget_cents: 7000, budget_period: "weekly" })).toBe(1000);
    expect(planDailyCents({ budget_cents: 30000, budget_period: "monthly" })).toBe(1000);
  });

  it("lets the caller's duration win over the plan's", () => {
    expect(planDailyCents(
      { budget_cents: 60000, budget_period: "lifetime", schedule: { duration_days: 30 } },
      { durationDays: 6 },
    )).toBe(10000);
  });

  it("returns 0 rather than guessing when there is no budget", () => {
    expect(planDailyCents({})).toBe(0);
    expect(planDailyCents(null)).toBe(0);
    expect(planDailyCents({ daily_budget_cents: 0, budget_cents: 0 })).toBe(0);
  });
});
