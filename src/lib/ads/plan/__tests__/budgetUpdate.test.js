import { describe, it, expect } from "vitest";
import { buildBudgetUpdate, convertBudgetCadence } from "../planEditTransforms";

/**
 * The budget is four fields that must agree. These pin the agreement, because a
 * plan that claims two different budgets spends the wrong one.
 */
describe("buildBudgetUpdate", () => {
  it("writes a daily budget and clears the lifetime one", () => {
    const out = buildBudgetUpdate({ schedule: { duration_days: 14 } }, { period: "daily", cents: 10000 });
    expect(out).toEqual({
      budget_period: "daily",
      daily_budget_cents: 10000,
      lifetime_budget_cents: null,
      budget_cents: 140000,
    });
  });

  it("writes a lifetime budget with the per-day pace it works out to", () => {
    const out = buildBudgetUpdate({ schedule: { duration_days: 14 } }, { period: "lifetime", cents: 140000 });
    expect(out.budget_period).toBe("lifetime");
    expect(out.lifetime_budget_cents).toBe(140000);
    expect(out.daily_budget_cents).toBe(10000);
  });

  // No duration means no day count to divide by. Holding the total beats
  // inventing a pace, and the caller says the end date is still needed.
  it("holds the total as the daily figure when no duration is set", () => {
    const out = buildBudgetUpdate({}, { period: "lifetime", cents: 140000 });
    expect(out.daily_budget_cents).toBe(140000);
    expect(out.budget_cents).toBe(140000);
  });

  it("leaves budget_cents alone on a daily budget with no duration", () => {
    const out = buildBudgetUpdate({}, { period: "daily", cents: 10000 });
    expect(out.budget_cents).toBeUndefined();
  });
});

describe("convertBudgetCadence", () => {
  // ⚠️ The PACE carries, not the number. Carrying the number turns $100 a day
  // into $100 total.
  it("carries the pace both ways", () => {
    expect(convertBudgetCadence(10000, { from: "daily", to: "lifetime", durationDays: 14 })).toBe(140000);
    expect(convertBudgetCadence(140000, { from: "lifetime", to: "daily", durationDays: 14 })).toBe(10000);
  });

  it("leaves the amount alone with no duration to convert through", () => {
    expect(convertBudgetCadence(10000, { from: "daily", to: "lifetime", durationDays: null })).toBe(10000);
  });
});
