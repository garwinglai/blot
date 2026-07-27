import { describe, it, expect } from "vitest";
import { projectPlanEconomics, calculateMinBudgetForLearning } from "../mathHelpers";

describe("projectPlanEconomics — single-source plan rollup", () => {
  it("returns null on missing / non-positive inputs", () => {
    expect(projectPlanEconomics({})).toBeNull();
    expect(projectPlanEconomics({ cpaCents: 0, dailyBudgetCents: 10000, durationDays: 14 })).toBeNull();
    expect(projectPlanEconomics({ cpaCents: 2100, dailyBudgetCents: 0, durationDays: 14 })).toBeNull();
    expect(projectPlanEconomics({ cpaCents: 2100, dailyBudgetCents: 10000, durationDays: 0 })).toBeNull();
  });

  it("total spend = daily × duration", () => {
    const r = projectPlanEconomics({ cpaCents: 2100, dailyBudgetCents: 10000, durationDays: 14 });
    expect(r.total_spend_cents).toBe(140000);
  });

  it("conversions = spend / cpa; weekly = 7×daily / cpa", () => {
    // $100/day, $21 CPA → 4.76 sales/day → ~33.3/week, 66.7 over 14 days.
    const r = projectPlanEconomics({ cpaCents: 2100, dailyBudgetCents: 10000, durationDays: 14 });
    expect(r.projected_weekly_conversions).toBeCloseTo(33.3, 1);
    expect(r.projected_conversions).toBeCloseTo(66.7, 1);
  });

  it("learning floor matches the canonical helper off the same CPA", () => {
    const r = projectPlanEconomics({ cpaCents: 2100, dailyBudgetCents: 10000, durationDays: 14 });
    expect(r.learning_floor_daily_cents).toBe(calculateMinBudgetForLearning(2100));
  });

  it("clears_learning_phase reflects the 50-events/week threshold", () => {
    // $100/day @ $21 → ~33/week → does NOT clear 50.
    const belowFloor = projectPlanEconomics({ cpaCents: 2100, dailyBudgetCents: 10000, durationDays: 14 });
    expect(belowFloor.clears_learning_phase).toBe(false);
    // Raise daily to the learning floor → clears.
    const atFloor = projectPlanEconomics({
      cpaCents: 2100,
      dailyBudgetCents: calculateMinBudgetForLearning(2100),
      durationDays: 14,
    });
    expect(atFloor.clears_learning_phase).toBe(true);
  });

  it("days_to_learning_exit = ceil(50 / events-per-day)", () => {
    // $150/day @ $21 → ~7.14 events/day → ceil(50/7.14) = 7 days.
    const r = projectPlanEconomics({ cpaCents: 2100, dailyBudgetCents: 15000, durationDays: 14 });
    expect(r.days_to_learning_exit).toBe(7);
  });
});
