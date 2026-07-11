import { describe, it, expect } from "vitest";
import { aggregateActualMetrics } from "../aggregateActualMetrics";
import { OBJECTIVE_PROFILES } from "../onDemand/objectiveProfiles";

// Mock the campaign_metrics_daily read: .from().select().eq().eq().eq().gte() → {data}.
function mockClient(rows) {
  const chain = { select: () => chain, eq: () => chain, gte: () => Promise.resolve({ data: rows }) };
  return { from: () => chain };
}

const day = (o = {}) => ({
  spend_cents: 0, impressions: 0, reach: 0, clicks: 0, link_clicks: 0, conversion_value_cents: 0,
  purchases: 0, leads: 0, installs: 0, engagement: 0, landing_page_views: 0, ...o,
});

describe("aggregateActualMetrics — objective-complete", () => {
  it("Sales: headline is purchases → cost per purchase + ROAS, rates from totals", async () => {
    const rows = [
      day({ spend_cents: 10000, impressions: 10000, reach: 8000, clicks: 200, link_clicks: 150, conversion_value_cents: 20000, purchases: 5 }),
      day({ spend_cents: 10000, impressions: 10000, reach: 8000, clicks: 200, link_clicks: 150, conversion_value_cents: 20000, purchases: 5 }),
    ];
    const m = await aggregateActualMetrics(mockClient(rows), "u", "c", "2026-07-01", OBJECTIVE_PROFILES.sales);
    expect(m.result_type).toBe("purchases");
    expect(m.result_count).toBe(10);
    expect(m.cost_per_result_cents).toBe(2000); // $200 spend / 10 = $20
    expect(m.cpa_cents).toBe(2000); // back-compat alias
    expect(m.conversions).toBe(10);
    expect(m.roas).toBe(2); // 40000 / 20000
    expect(m.cpm_cents).toBe(1000);
    expect(m.ctr_pct).toBe(2);
    expect(m.cvr_pct).toBeCloseTo(3.33, 1); // 10 / 300 link clicks
    expect(m.frequency).toBe(1.25); // 20000 impressions / 16000 reach
    expect(m.days_with_data).toBe(2);
  });

  it("Awareness: headline is reach; frequency + CPM are the real signal (no purchases)", async () => {
    const rows = [day({ spend_cents: 5000, impressions: 20000, reach: 10000 })];
    const m = await aggregateActualMetrics(mockClient(rows), "u", "c", "2026-07-01", OBJECTIVE_PROFILES.awareness);
    expect(m.result_type).toBe("reach");
    expect(m.result_count).toBe(10000);
    expect(m.frequency).toBe(2); // 20000 / 10000
    expect(m.cpm_cents).toBe(250); // 5000 / 20000 * 1000
    expect(m.roas).toBe(0); // no revenue
  });

  it("App: headline is installs → cost per install", async () => {
    const rows = [day({ spend_cents: 6000, impressions: 4000, clicks: 300, link_clicks: 250, installs: 20 })];
    const m = await aggregateActualMetrics(mockClient(rows), "u", "c", "2026-07-01", OBJECTIVE_PROFILES.app);
    expect(m.result_type).toBe("installs");
    expect(m.result_count).toBe(20);
    expect(m.cost_per_result_cents).toBe(300); // $60 / 20 = $3
    expect(m.installs).toBe(20);
  });

  it("Engagement: headline is engagement count", async () => {
    const rows = [day({ spend_cents: 3000, impressions: 50000, reach: 30000, engagement: 1200 })];
    const m = await aggregateActualMetrics(mockClient(rows), "u", "c", "2026-07-01", OBJECTIVE_PROFILES.engagement);
    expect(m.result_type).toBe("engagement");
    expect(m.result_count).toBe(1200);
    expect(m.cost_per_result_cents).toBe(3); // 3000 / 1200 = 2.5 → rounds to 3
  });

  it("returns a zeroed shape (not null) when there are no rows", async () => {
    const m = await aggregateActualMetrics(mockClient([]), "u", "c", "2026-07-01", OBJECTIVE_PROFILES.leads);
    expect(m.days_with_data).toBe(0);
    expect(m.result_type).toBe("leads");
    expect(m.result_count).toBe(0);
    expect(m.cost_per_result_cents).toBeNull();
  });

  it("defaults to the Sales profile when none is passed", async () => {
    const rows = [day({ spend_cents: 1000, purchases: 2 })];
    const m = await aggregateActualMetrics(mockClient(rows), "u", "c", "2026-07-01");
    expect(m.result_type).toBe("purchases");
  });
});
