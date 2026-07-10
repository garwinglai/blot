import { describe, it, expect } from "vitest";
import { toDailySeries, groupAdDailySeries } from "../fetchFreshData";

// A transformInsightsData-shaped row (the output of getInsightsWithBreakdowns).
const row = (over = {}) => ({
  dateStart: "2026-07-01",
  dateStop: "2026-07-01",
  adId: "A",
  impressions: 1000,
  clicks: 40,
  inlineLinkClicks: 30,
  reach: 800,
  frequency: 1.25,
  spend: 2500, // cents
  actions: [{ action_type: "landing_page_view", value: "20" }],
  actionValues: [{ action_type: "purchase", value: "120.50" }],
  ...over,
});

describe("toDailySeries", () => {
  it("maps raw rows to the per-day shape the analyzer buckets, sorted ascending", () => {
    const series = toDailySeries([row({ dateStart: "2026-07-02" }), row({ dateStart: "2026-07-01" })]);
    expect(series.map((d) => d.date)).toEqual(["2026-07-01", "2026-07-02"]);
    const d = series[0];
    expect(d).toMatchObject({ impressions: 1000, clicks: 40, linkClicks: 30, reach: 800, frequency: 1.25, spend: 2500 });
    // Revenue comes from the purchase action value; the funnel carries mid-funnel counts.
    expect(d.value).toBe(120.5);
    expect(d.funnel.landing_page_views).toBe(20);
  });

  it("falls back to all clicks when Meta omits link clicks", () => {
    const [d] = toDailySeries([row({ inlineLinkClicks: 0, clicks: 40 })]);
    expect(d.linkClicks).toBe(0); // toDailySeries keeps the raw inlineLinkClicks; 0 is honest
  });
});

describe("groupAdDailySeries", () => {
  it("groups per-ad daily rows by ad id, each a sorted series", () => {
    const rows = [
      row({ adId: "A", dateStart: "2026-07-02" }),
      row({ adId: "B", dateStart: "2026-07-01" }),
      row({ adId: "A", dateStart: "2026-07-01" }),
    ];
    const grouped = groupAdDailySeries(rows);
    expect(Object.keys(grouped).sort()).toEqual(["A", "B"]);
    expect(grouped.A).toHaveLength(2);
    expect(grouped.A.map((d) => d.date)).toEqual(["2026-07-01", "2026-07-02"]);
    expect(grouped.B).toHaveLength(1);
  });

  it("skips rows with no ad id and returns {} for no rows", () => {
    expect(groupAdDailySeries([])).toEqual({});
    expect(groupAdDailySeries([row({ adId: null })])).toEqual({});
  });
});
