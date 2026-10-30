import { describe, it, expect } from "vitest";
import { referencePrice, chanceOfAtMost, resultsVsReference } from "../resultOdds";

describe("referencePrice", () => {
  it("prefers break-even, then the goal, then a readable campaign average", () => {
    expect(referencePrice({ breakeven_cpa_cents: 3000, goal_cost_per_result_cents: 2000 })).toEqual({ cents: 3000, basis: "break_even" });
    expect(referencePrice({ goal_cost_per_result_cents: 2000, result_cost_cents: 900, results: 40 })).toEqual({ cents: 2000, basis: "goal" });
    expect(referencePrice({ result_cost_cents: 900, results: 40 })).toEqual({ cents: 900, basis: "campaign_average" });
  });
  it("has nothing to measure against when the campaign's own average rests on too few results", () => {
    expect(referencePrice({ result_cost_cents: 900, results: 4 })).toBeNull();
  });
});

describe("chanceOfAtMost", () => {
  it("matches Poisson by hand", () => {
    expect(chanceOfAtMost(0, 3)).toBeCloseTo(Math.exp(-3), 6);
    expect(chanceOfAtMost(2, 3)).toBeCloseTo(Math.exp(-3) * (1 + 3 + 4.5), 6);
  });
  it("does not underflow on a big spend", () => {
    expect(chanceOfAtMost(1000, 1000)).toBeGreaterThan(0.5);
  });
});

describe("resultsVsReference", () => {
  const ref = { cents: 800, basis: "campaign_average" };
  it("calls $40 for 0 leads at $8 a lead a real loser", () => {
    expect(resultsVsReference({ spend: 4000, conversions: 0 }, ref).chance_this_few_pct).toBeLessThan(1);
  });
  it("calls $24 for 2 leads a small sample", () => {
    expect(resultsVsReference({ spend: 2400, conversions: 2 }, ref).chance_this_few_pct).toBeGreaterThan(40);
  });
  it("is absent with no spend or no reference", () => {
    expect(resultsVsReference({ spend: 0 }, ref)).toBeNull();
    expect(resultsVsReference({ spend: 4000 }, null)).toBeNull();
  });
});
