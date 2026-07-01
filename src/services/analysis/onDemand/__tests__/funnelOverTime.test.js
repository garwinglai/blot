import { describe, it, expect } from "vitest";
import { buildFunnelOverTime } from "../gatherFacts";
import { OBJECTIVE_PROFILES } from "../objectiveProfiles";

const SALES = OBJECTIVE_PROFILES.sales;
const LEADS = OBJECTIVE_PROFILES.leads;

// One day row in the shape fetchFreshData.summarizeDailyTrend produces: spend in
// cents, value in dollars, mid-funnel counts under `funnel`.
function day(date, { impressions = 1000, clicks = 20, spend = 5000, value = 100, lpv = 15, purchases = 2 } = {}) {
  return { date, impressions, clicks, linkClicks: clicks, spend, value, funnel: { landing_page_views: lpv, purchases } };
}

// N consecutive days starting from a Monday-ish anchor.
function days(n, opts) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.UTC(2026, 5, 1) + i * 86400000).toISOString().slice(0, 10);
    out.push(day(d, typeof opts === "function" ? opts(i) : opts));
  }
  return out;
}

describe("buildFunnelOverTime", () => {
  it("returns null with fewer than two days", () => {
    expect(buildFunnelOverTime([], SALES)).toBeNull();
    expect(buildFunnelOverTime(days(1), SALES)).toBeNull();
  });

  it("caps the daily view at the last 7 days", () => {
    const r = buildFunnelOverTime(days(20), SALES);
    expect(r.daily[0].points.length).toBe(7);
  });

  it("omits weekly until there are two weeks to compare", () => {
    expect(buildFunnelOverTime(days(5), SALES).weekly).toBeNull();
    expect(buildFunnelOverTime(days(20), SALES).weekly).not.toBeNull();
  });

  it("keeps at most 4 weekly buckets", () => {
    const r = buildFunnelOverTime(days(60), SALES);
    expect(r.weekly[0].points.length).toBeLessThanOrEqual(4);
  });

  it("computes rates from summed counts, not averaged ratios", () => {
    // Two days: click rate = (20+20)/(1000+1000) = 2.0%
    const r = buildFunnelOverTime(days(2), SALES);
    const ctr = r.daily.find((m) => m.key === "ctr");
    expect(ctr.points.at(-1).value).toBeCloseTo(2.0, 5);
  });

  it("flags the settling tail on outcome metrics only", () => {
    const r = buildFunnelOverTime(days(7), SALES);
    const ctr = r.daily.find((m) => m.key === "ctr"); // delivery, settles same-day
    const roas = r.daily.find((m) => m.key === "roas"); // outcome, lags ~2 days
    expect(ctr.points.some((p) => p.settling)).toBe(false);
    expect(roas.points.slice(-2).every((p) => p.settling)).toBe(true);
    expect(roas.points.slice(0, -2).some((p) => p.settling)).toBe(false);
  });

  it("picks ROAS for revenue objectives and cost-per-result for non-revenue", () => {
    expect(buildFunnelOverTime(days(3), SALES).daily.some((m) => m.key === "roas")).toBe(true);
    const leads = buildFunnelOverTime(days(3), LEADS).daily;
    expect(leads.some((m) => m.key === "cpa")).toBe(true);
    expect(leads.find((m) => m.key === "cpa").lower_is_better).toBe(true);
  });
});
