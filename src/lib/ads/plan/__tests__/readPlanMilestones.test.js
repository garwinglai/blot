import { describe, it, expect } from "vitest";
import { readPlanMilestones } from "../readPlanMilestones";

/** Both real: 01c06d32 (thin, never reaches a call) and 0121f5c0 (healthy). */
const thin = {
  objective: "LEADS",
  daily_budget_cents: 5000,
  schedule: { duration_days: 30 },
  hypothesis: { projected_outcomes: { result_basis: "lead" } },
  commitment: {
    goal_cost_per_result_cents: 9412,
    test: { compares: "angles", sides_compared: 2, results_to_call: 25 },
  },
};

const healthy = {
  objective: "SALES",
  daily_budget_cents: 30000,
  schedule: { duration_days: 14 },
  commitment: {
    goal_cost_per_result_cents: 3676,
    test: { compares: "angles", sides_compared: 3, results_to_call: 25 },
  },
};

const row = (plan, key) => readPlanMilestones(plan).rows.find((r) => r.key === key);

describe("readPlanMilestones", () => {
  it("says what each answer takes, and when this budget gets there", () => {
    // $1,500 at $94.12 is 15 leads over 30 days, so 10 of them lands around day 20.
    expect(row(thin, "cost")).toMatchObject({
      learn: "What a lead really costs you", takes: "10 leads", day: 20, state: "in_window",
    });
    // 7 an angle against 25. The call is 108 days into a 30-day run, and it says so.
    expect(row(thin, "winner")).toMatchObject({
      learn: "Which angle wins", takes: "25 per angle", day: 108, state: "past_window",
    });
  });

  it("shows a healthy plan reaching both answers inside its window", () => {
    expect(row(healthy, "cost")).toMatchObject({ day: 2, state: "in_window" });
    expect(row(healthy, "winner")).toMatchObject({ day: 10, state: "in_window" });
    expect(readPlanMilestones(healthy).rows.every((r) => r.state === "in_window")).toBe(true);
  });

  /**
   * ⚠️ THE DATES ARE A CONSEQUENCE OF THE BUDGET, NOT A CALENDAR. This is the whole point:
   * buildGamePlan gave every 30-day plan the same days whatever it was spending.
   */
  it("moves the dates when the budget moves", () => {
    expect(row({ ...thin, daily_budget_cents: 20000 }, "cost").day).toBe(5);
    expect(row({ ...thin, daily_budget_cents: 20000 }, "winner")).toMatchObject({ day: 25, state: "in_window" });
    expect(row({ ...thin, daily_budget_cents: 1000 }, "cost")).toMatchObject({ day: 100, state: "past_window" });
  });

  it("offers the free lever only when there is a side to drop", () => {
    expect(row(thin, "winner").lever).toBeNull();
    const three = { ...thin, commitment: { ...thin.commitment, test: { compares: "angles", sides_compared: 3, results_to_call: 25 } } };
    expect(row(three, "winner").lever).toEqual({ sides: 2, daysToCall: 100 });
  });

  it("always says the ads are running, and says nothing it cannot work out", () => {
    const bare = readPlanMilestones({ schedule: { duration_days: 14 } });
    expect(bare.rows.map((r) => r.key)).toEqual(["delivering"]);
    expect(readPlanMilestones({})).toBeNull();
    expect(readPlanMilestones(null)).toBeNull();
    // Nothing compared means no winner to name, so that row never appears.
    const solo = { ...thin, commitment: { ...thin.commitment, test: { compares: "nothing" } } };
    expect(readPlanMilestones(solo).rows.map((r) => r.key)).toEqual(["delivering", "cost"]);
  });
});
