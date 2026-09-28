import { describe, it, expect } from "vitest";
import { buildResultTrend, funnelStages } from "../gatherFacts";
import { OBJECTIVE_PROFILES } from "../objectiveProfiles";

describe("buildResultTrend", () => {
  it("revenue objective → ROAS series (value / spend) with break-even target", () => {
    const daily = [
      { spend: 10000, value: 180 }, // $100 spend, $180 value → 1.8x
      { spend: 10000, value: 200 }, // 2.0x
      { spend: 10000, value: 240 }, // 2.4x
    ];
    const t = buildResultTrend(daily, OBJECTIVE_PROFILES.sales, { breakeven_roas: 2 });
    expect(t.revenue).toBe(true);
    expect(t.series).toEqual([1.8, 2.0, 2.4]);
    expect(t.target).toBe(2);
  });

  it("cost objective → cost-per-result series (spend / results), down is good", () => {
    const daily = [
      { spend: 10000, funnel: { leads: 10 } }, // $100 / 10 = $10
      { spend: 10000, funnel: { leads: 20 } }, // $5
    ];
    const t = buildResultTrend(daily, OBJECTIVE_PROFILES.leads, { goal_cost_per_result_cents: 1200 });
    expect(t.revenue).toBe(false);
    expect(t.series[0]).toBeCloseTo(10, 5);
    expect(t.series[1]).toBeCloseTo(5, 5);
    expect(t.target).toBe(12); // $12 from 1200 cents
  });

  it("drops days with no spend / no results rather than charting zeros", () => {
    const daily = [{ spend: 0, value: 0 }, { spend: 10000, value: 300 }];
    const t = buildResultTrend(daily, OBJECTIVE_PROFILES.sales, {});
    expect(t.series).toEqual([3.0]);
  });
});

describe("buildResultTrend — calendar period comparison", () => {
  const L = OBJECTIVE_PROFILES.leads;

  it("all-time compares month over month", () => {
    const daily = [
      { date: "2026-01-10", spend: 10000, funnel: { leads: 10 } }, // Jan
      { date: "2026-01-20", spend: 10000, funnel: { leads: 10 } }, // Jan → $200/20 = $10
      { date: "2026-02-10", spend: 10000, funnel: { leads: 5 } }, // Feb → $100/5 = $20
    ];
    const t = buildResultTrend(daily, L, {}, "maximum");
    expect(t.compare_label).toBe("vs last month");
    expect(t.trend_pct).toBe(100); // $20 vs $10
  });

  it("14+ day window compares week over week", () => {
    const daily = [
      { date: "2026-01-01", spend: 10000, funnel: { leads: 10 } }, // $10
      { date: "2026-01-10", spend: 10000, funnel: { leads: 20 } }, // next week → $5
    ];
    const t = buildResultTrend(daily, L, {}, "last_30d");
    expect(t.compare_label).toBe("vs last week");
    expect(t.trend_pct).toBe(-50); // $10 → $5
  });

  it("under 14 days compares day over day", () => {
    const daily = [
      { date: "2026-01-01", spend: 10000, funnel: { leads: 10 } }, // $10
      { date: "2026-01-02", spend: 10000, funnel: { leads: 5 } }, // $20
    ];
    const t = buildResultTrend(daily, L, {}, "last_7d");
    expect(t.compare_label).toBe("vs yesterday");
    expect(t.trend_pct).toBe(100);
  });
});

describe("funnelStages per-stage series", () => {
  it("attaches a daily rate series to each transition stage", () => {
    const daily = [
      { impressions: 1000, clicks: 50, funnel: {} }, // 5% CTR
      { impressions: 1000, clicks: 60, funnel: {} }, // 6% CTR
    ];
    const stages = funnelStages({ impressions: 2000, clicks: 110, funnel: {} }, OBJECTIVE_PROFILES.sales, daily);
    const clicks = stages.find((s) => s.key === "clicks");
    expect(clicks.series).toEqual([0.05, 0.06]);
    // Entry stage has no inbound rate, so no series.
    expect(stages.find((s) => s.key === "impressions").series).toEqual([]);
  });
});
