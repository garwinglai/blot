import { describe, it, expect } from "vitest";
import { projectReadiness, MIN_IMPRESSIONS, MIN_CLICKS, MIN_CONVERSIONS_FOR_ECON } from "../gatherFacts";
import { profileForObjective } from "../objectiveProfiles";

const LEADS = profileForObjective("OUTCOME_LEADS");
const AWARENESS = profileForObjective("OUTCOME_AWARENESS");
const sig = (over = {}) => ({ impressions: 0, clicks: 0, conversions: 0, ...over });

/**
 * ⚠️ "NOT ENOUGH DATA YET" IS A DEAD END. It is also exactly when people kill a
 * campaign that was never given a chance. The floors and the pace are both known,
 * so the wait is arithmetic.
 */
describe("day one, 500 impressions", () => {
  const p = () => projectReadiness(sig({ impressions: 250, clicks: 8, conversions: 1 }), 1, LEADS);

  it("projects each gap off the pace per day OF DELIVERY", () => {
    expect(p().days_of_delivery).toBe(1);
    expect(p().gaps).toEqual([
      { measures: "delivery", metric: "impressions", have: 250, need: MIN_IMPRESSIONS, per_day: 250, days_to_go: 1 },
      { measures: "delivery", metric: "clicks", have: 8, need: MIN_CLICKS, per_day: 8, days_to_go: 2 },
      { measures: "cost per result", metric: "results", have: 1, need: MIN_CONVERSIONS_FOR_ECON, per_day: 1, days_to_go: 9 },
    ]);
  });

  /** The whole point of the split: the creative read is 2 days out, the cost read 9. */
  it("dates delivery and economics separately", () => {
    expect(p().delivery).toEqual({ readable: false, days_to_go: 2 });
    expect(p().economics).toEqual({ readable: false, days_to_go: 9 });
  });

  it("waits for the slowest gap in a half, not the first", () => {
    expect(p().delivery.days_to_go).toBe(2); // clicks, not impressions
  });
});

describe("halves that are already readable", () => {
  it("marks delivery readable while economics still waits", () => {
    const p = projectReadiness(sig({ impressions: 9000, clicks: 300, conversions: 2 }), 6, LEADS);
    expect(p.delivery).toEqual({ readable: true, days_to_go: 0 });
    expect(p.economics.readable).toBe(false);
    expect(p.gaps.map((g) => g.metric)).toEqual(["results"]);
  });

  it("has nothing left to wait for once both clear", () => {
    const p = projectReadiness(sig({ impressions: 9000, clicks: 300, conversions: 40 }), 6, LEADS);
    expect(p.gaps).toEqual([]);
    expect(p.delivery.readable && p.economics.readable).toBe(true);
  });
});

/**
 * ⚠️ A DATE BUILT BY IGNORING THE METRIC THAT IS NOT MOVING IS THE CONFIDENT
 * WRONG ANSWER. Zero results at any pace is still zero.
 */
describe("what cannot be dated", () => {
  it("refuses a date when the metric is not accruing at all", () => {
    const p = projectReadiness(sig({ impressions: 9000, clicks: 300, conversions: 0 }), 6, LEADS);
    expect(p.gaps[0].days_to_go).toBe(null);
    expect(p.economics).toEqual({ readable: false, days_to_go: null });
  });

  it("says nothing at all before the campaign has delivered a day", () => {
    expect(projectReadiness(sig({ impressions: 40 }), 0, LEADS)).toBe(null);
  });
});

/** An awareness campaign's learning is CPM and reach; it never waits on clicks. */
describe("objectives that do not need clicks", () => {
  it("leaves the click floor out for a shallow objective", () => {
    const p = projectReadiness(sig({ impressions: 250, clicks: 0, conversions: 0 }), 1, AWARENESS);
    expect(p.gaps.map((g) => g.metric)).not.toContain("clicks");
  });
});
