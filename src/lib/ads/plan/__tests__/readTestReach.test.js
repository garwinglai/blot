import { describe, it, expect } from "vitest";
import { readTestReach, readPhaseDetail } from "../readTestReach";
import { readRoadmap } from "../readCampaignStrategy";

/**
 * Both plans are real. 01c06d32 is the one that promised a call it could not make, in
 * three places at once; 0121f5c0 is one that genuinely reaches it, so the honest copy has
 * to survive on a healthy plan too.
 */
const plan = (over) => ({
  daily_budget_cents: 5000,
  schedule: { duration_days: 30 },
  commitment: {
    goal_cost_per_result_cents: 9412,
    test: { compares: "angles", sides_compared: 2, results_to_call: 25, results_per_side_expected: 7 },
    ...over,
  },
});

const healthy = {
  daily_budget_cents: 30000,
  schedule: { duration_days: 14 },
  commitment: {
    goal_cost_per_result_cents: 3676,
    test: { compares: "angles", sides_compared: 3, results_to_call: 25, results_per_side_expected: 38 },
  },
};

describe("readTestReach", () => {
  it("says a thin plan will not reach the call, and how far off it is", () => {
    const r = readTestReach(plan());
    // $1,500 at $94.12 is 15 results, 7 an angle against the 25 a call takes.
    expect(r).toMatchObject({ perSide: 7, toCall: 25, sides: 2, reachesCall: false, daysToCall: 108 });
    // Two sides is the floor. There is nothing to drop, so nothing is offered.
    expect(r.fewerSides).toBeNull();
  });

  it("offers the free lever only when there is a side to drop", () => {
    const three = readTestReach(plan({ test: { compares: "angles", sides_compared: 3, results_to_call: 25 } }));
    expect(three.perSide).toBe(5);
    expect(three.fewerSides).toEqual({ sides: 2, daysToCall: 100 });
  });

  it("confirms a plan that does reach it, rather than only ever warning", () => {
    const r = readTestReach(healthy);
    // $4,200 at $36.76 is 114 sales, 38 an angle.
    expect(r).toMatchObject({ perSide: 38, reachesCall: true, daysToCall: null, fewerSides: null });
  });

  /**
   * ⚠️ THE LIVE SETTINGS DECIDE, NOT THE STORED PROMISE. `results_per_side_expected: 7`
   * is what the plan committed to at launch; halving the budget afterwards does not make
   * a result cheaper, it buys fewer of them. A stored figure would keep saying 7.
   */
  it("re-derives from the budget on screen instead of the stored promise", () => {
    expect(readTestReach({ ...plan(), daily_budget_cents: 2500 }).perSide).toBe(3);
    expect(readTestReach({ ...plan(), daily_budget_cents: 20000 }).reachesCall).toBe(true);
  });

  it("has nothing to say when nothing is being compared", () => {
    expect(readTestReach(plan({ test: { compares: "nothing" } }))).toBeNull();
    expect(readTestReach(plan({ test: { compares: "angles", sides_compared: 1 } }))).toBeNull();
    expect(readTestReach({ daily_budget_cents: 5000, schedule: { duration_days: 30 } })).toBeNull();
    expect(readTestReach(null)).toBeNull();
  });
});

describe("the timeline it feeds", () => {
  /**
   * ⚠️ THE PHASE COPY WAS HARDCODED AND PROMISED THE CUT ON EVERY PLAN. This is the
   * regression that matters: the panel told an owner "Angles clearly behind are stopped"
   * at day 7 of a campaign whose own numbers put that call 108 days out.
   */
  it("never promises a cut the plan cannot make", () => {
    const thin = readRoadmap(plan()).phases.find((p) => p.key === "read");
    expect(thin.detail).not.toContain("Angles clearly behind are stopped");
    expect(thin.detail).toContain("takes about 25 results each");
    expect(thin.title).toBe("Read the cost");

    const good = readRoadmap(healthy).phases.find((p) => p.key === "read");
    expect(good.detail).toBe("Angles clearly behind are stopped. Their budget moves to the ones working.");
    expect(good.title).toBe("Read results and cut");
  });

  // A plan with no commitment at all (imported, or built before commitments existed)
  // keeps the original copy rather than losing its timeline.
  it("falls back to the plain phase when there is nothing to check against", () => {
    expect(readPhaseDetail(null)).toContain("Angles clearly behind are stopped");
  });
});
