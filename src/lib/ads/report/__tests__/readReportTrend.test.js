/**
 * The day chart. Two things decide whether it tells the truth: which series it draws, and how it
 * treats the days Meta has not finished crediting.
 */
import { describe, it, expect } from "vitest";
import { readReportTrend, formatTrendValue } from "../readReportTrend";

const day = (label, value, settling = false) => ({ label, value, settling });

const LEADS = {
  economics: { goal_cost_per_result_cents: 3097 },
  funnel_over_time: {
    daily: [
      { key: "ctr", label: "Click rate", unit: "%", points: [day("Aug 20", 3.5), day("Aug 21", 4.8)] },
      {
        key: "cpa", label: "Cost per lead", unit: "$", lower_is_better: true,
        points: [day("Aug 20", null), day("Aug 21", 58.44), day("Aug 22", 22.10), day("Aug 25", 19.00, true)],
      },
    ],
  },
};

const SALES = {
  economics: {},
  funnel_over_time: {
    daily: [
      { key: "ctr", label: "Click rate", unit: "%", points: [day("Sep 1", 1.2)] },
      {
        key: "roas", label: "Return on ad spend", unit: "x", lower_is_better: false,
        points: [day("Sep 1", 0.77), day("Sep 2", 1.42), day("Sep 3", null), day("Sep 4", 0.9, true)],
      },
    ],
  },
};

describe("readReportTrend", () => {
  it("draws the money series, never the click rate that happens to be first", () => {
    expect(readReportTrend(SALES).key).toBe("roas");
    expect(readReportTrend(LEADS).key).toBe("cpa");
  });

  it("puts the line at $1 back for a campaign that sells", () => {
    const t = readReportTrend(SALES);
    expect(t.line).toBe(1);
    expect(t.lineLabel).toBe("$1.00");
    expect(t.lowerIsBetter).toBe(false);
    // 0.77 did not pay for itself, 1.42 did.
    expect(t.points.map((p) => p.meets)).toEqual([false, true, null, false]);
  });

  it("puts the line at the committed goal when there is no sale to price", () => {
    const t = readReportTrend(LEADS);
    expect(t.line).toBeCloseTo(30.97, 2);
    expect(t.lineLabel).toBe("goal $30.97");
    expect(t.lowerIsBetter).toBe(true);
    // ⚠️ CHEAPER IS BETTER HERE, so the test flips. $58.44 misses, $22.10 clears.
    expect(t.points.map((p) => p.meets)).toEqual([null, false, true, true]);
  });

  it("keeps a day with no result as blank rather than as a failure", () => {
    // A day that produced nothing has no cost per result. Drawing it as a miss would invent a
    // bad day out of an empty one.
    const t = readReportTrend(LEADS);
    expect(t.points[0]).toMatchObject({ value: null, meets: null });
    expect(t.blankDays).toBe(1);
  });

  it("marks the days Meta has not finished crediting", () => {
    /**
     * ⚠️ WITHOUT THIS EVERY CHART SHOWS A DECLINE. Conversions keep landing on a day for about a
     * week, so the newest days always read low, and a chart that drew them like the rest would
     * report a downturn on a healthy campaign every single time.
     */
    expect(readReportTrend(SALES).points.at(-1).settling).toBe(true);
    expect(readReportTrend(LEADS).points.at(-1).settling).toBe(true);
  });

  it("scales to the line as well as the bars, so the line is never off the top", () => {
    const quiet = { economics: { goal_cost_per_result_cents: 9000 }, funnel_over_time: { daily: [
      { key: "cpa", label: "Cost per lead", unit: "$", points: [day("a", 10), day("b", 12)] },
    ] } };
    expect(readReportTrend(quiet).max).toBe(90);
  });

  it("draws nothing on one real day, or none", () => {
    const one = { funnel_over_time: { daily: [{ key: "roas", points: [day("a", 1.2), day("b", null)] }] } };
    expect(readReportTrend(one)).toBeNull();
    expect(readReportTrend({ funnel_over_time: { daily: [] } })).toBeNull();
    expect(readReportTrend(null)).toBeNull();
  });

  it("formats a point the way its own unit reads", () => {
    expect(formatTrendValue(1.4236, "x")).toBe("1.42x");
    expect(formatTrendValue(58.4, "$")).toBe("$58.40");
    expect(formatTrendValue(null, "$")).toBe("");
  });
});
