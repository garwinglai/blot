import { describe, it, expect } from "vitest";
import {
  normalizeBudgetSchedules, readBudgetSchedules, budgetSchedulesSummary,
  describeBudgetSchedule, raisedDailyCents, budgetScheduleError, toMetaBudgetSchedule,
  MAX_BUDGET_MULTIPLE,
} from "../budgetSchedules";

const row = (over = {}) => ({
  id: "bs_1", start_date: "2026-11-28", end_date: "2026-12-01", value_cents: 20_000, ...over,
});

describe("normalizeBudgetSchedules", () => {
  it("drops anything that could not be sent", () => {
    expect(normalizeBudgetSchedules([
      row(),
      { start_date: "2026-11-28" },            // no end, no amount
      { start_date: "2026-11-28", end_date: "2026-12-01", value_cents: 0 },
      null,
    ])).toHaveLength(1);
    expect(normalizeBudgetSchedules(null)).toEqual([]);
  });

  it("orders them by when they start, so the list reads as a calendar", () => {
    const out = normalizeBudgetSchedules([
      row({ id: "b", start_date: "2026-12-20", end_date: "2026-12-26" }),
      row({ id: "a", start_date: "2026-11-28", end_date: "2026-12-01" }),
    ]);
    expect(out.map((r) => r.id)).toEqual(["a", "b"]);
  });
});

/**
 * ⚠️ THE LIST LIVES WHERE THE MONEY LIVES. "Add $50 a day" written once to a campaign is $50;
 * written to each of three ad sets it is $150. Reading it from the wrong level is the shape
 * of that bug.
 */
describe("readBudgetSchedules", () => {
  it("reads the plan under a campaign budget and the ad set under ad set budgets", () => {
    const planData = { budget_schedules: [row({ id: "campaign" })] };
    const adSet = { budget_schedules: [row({ id: "adset" })] };
    expect(readBudgetSchedules({ planData, adSet, budgetLevel: "campaign" })[0].id).toBe("campaign");
    expect(readBudgetSchedules({ planData, adSet, budgetLevel: "adset" })[0].id).toBe("adset");
  });
});

describe("what a period says it will do", () => {
  it("states the amount as an increase AND what the budget becomes", () => {
    const line = describeBudgetSchedule(row(), 10_000);
    expect(line).toContain("+$200 a day");
    expect(line).toContain("$300 a day");
  });

  /**
   * ⚠️ NO DOLLAR FIGURE WITHOUT A BUDGET TO ADD IT TO. A draft can carry a period before it
   * carries a budget, and "$200 a day" invented over a blank budget is a promise the page
   * cannot keep.
   */
  it("says only the increase when there is no budget yet", () => {
    expect(describeBudgetSchedule(row(), 0)).toContain("+$200 a day");
    expect(raisedDailyCents(row(), 0)).toBe(0);
  });

  it("counts them the way an owner would", () => {
    expect(budgetSchedulesSummary([])).toBe("None scheduled");
    expect(budgetSchedulesSummary([row()])).toBe("1 increase scheduled");
    expect(budgetSchedulesSummary([row(), row({ id: "b" })])).toBe("2 increases scheduled");
  });
});

describe("budgetScheduleError", () => {
  it("catches the things Meta would reject, in the owner's words", () => {
    expect(budgetScheduleError(row({ end_date: "2026-11-01" }))).toMatch(/after the start/i);
    expect(budgetScheduleError(row({ value_cents: 0 }))).toMatch(/how much/i);
    expect(budgetScheduleError({ ...row(), start_date: null })).toMatch(/start and an end/i);
  });

  /**
   * ⚠️ CHECKED HERE, NOT AT THE API. The POST happens at push, minutes or days after the row
   * was typed, and finding out then means a launch that half-succeeded.
   */
  it("enforces Meta's ceiling of 8x the daily budget and says what would fit", () => {
    const base = 10_000;
    expect(budgetScheduleError(row({ value_cents: base * (MAX_BUDGET_MULTIPLE - 1) }), base)).toBeNull();
    const over = budgetScheduleError(row({ value_cents: base * MAX_BUDGET_MULTIPLE }), base);
    expect(over).toMatch(/8×/);
    expect(over).toContain("$700");
  });

  it("does not guess a ceiling it has no budget to measure against", () => {
    expect(budgetScheduleError(row({ value_cents: 9_999_999 }), 0)).toBeNull();
  });
});

describe("toMetaBudgetSchedule", () => {
  /**
   * ⚠️ ABSOLUTE ONLY, AND THE UNIT IS CENTS. Meta's budget_value_type also takes MULTIPLIER,
   * but the docs do not say whether an int64 multiplier is `2` or `200` — and on this field
   * a wrong guess either fails the push or asks for 200x the daily budget. ABSOLUTE's unit
   * is not in doubt, so it is the only one Blot writes until a live probe answers the other.
   */
  it("sends cents as an ABSOLUTE increase", () => {
    const out = toMetaBudgetSchedule(row());
    expect(out.budget_value).toBe(20_000);
    expect(out.budget_value_type).toBe("ABSOLUTE");
  });

  it("runs to the END of the end date, which is what picking that date means", () => {
    const out = toMetaBudgetSchedule(row());
    expect(out.time_start).toBe(Math.floor(Date.parse("2026-11-28T00:00:00Z") / 1000));
    expect(out.time_end).toBe(Math.floor(Date.parse("2026-12-01T23:59:59Z") / 1000));
    // Meta needs at least three hours; a whole day clears that by construction.
    expect(out.time_end - out.time_start).toBeGreaterThan(3 * 3600);
  });
});
