import { describe, it, expect } from "vitest";
import { buildDiagnosis } from "../buildDiagnosis";

const ACTIVE = { effectiveStatus: "ACTIVE" };

describe("buildDiagnosis — objective-aware funnels", () => {
  it("scores a leads campaign on leads, not an ecom cart funnel", () => {
    const fresh = {
      last7Days: { impressions: 50000, clicks: 750, conversions: 60, spend: 60000, funnel: { leads: 60 } },
      lifetime: { impressions: 300000, clicks: 4500, conversions: 360, spend: 360000, funnel: { leads: 360 } },
      campaignDetail: { ...ACTIVE, objective: "OUTCOME_LEADS" },
      dailyTrend: {},
    };
    const d = buildDiagnosis(fresh, {});
    expect(d.status).toBe("ok");
    expect(d.objective_profile.key).toBe("leads");
    expect(d.objective_profile.cost_label).toBe("Cost per lead");
    expect(d.funnel.stages.map((s) => s.key)).toEqual(["impressions", "clicks", "leads"]);
    // No phantom add-to-cart stage or bottleneck.
    expect(d.funnel.stages.find((s) => s.key === "add_to_carts")).toBeUndefined();
    expect(d.funnel.bottleneck?.stage).not.toBe("add_to_carts");
    // Cost-per-lead economics, no ROAS invented.
    expect(d.economics.revenue).toBe(false);
    expect(d.economics.results).toBe(60);
    expect(d.economics.cpa_cents).toBe(1000); // $600 / 60 = $10
    expect(d.economics.roas).toBeNull();
  });

  it("surfaces landing page views for an on-site leads funnel, drops it for instant forms", () => {
    const onSite = buildDiagnosis(
      {
        current: { impressions: 50000, clicks: 750, conversions: 60, spend: 60000, funnel: { landing_page_views: 400, leads: 60 } },
        window: "maximum",
        lifetime: { impressions: 300000, clicks: 4500, funnel: {} },
        campaignDetail: { ...ACTIVE, objective: "OUTCOME_LEADS" },
        dailyTrend: {},
      },
      {},
    );
    expect(onSite.funnel.stages.map((s) => s.key)).toEqual(["impressions", "clicks", "landing_page_views", "leads"]);

    const instant = buildDiagnosis(
      {
        current: { impressions: 50000, clicks: 750, conversions: 60, spend: 60000, funnel: { landing_page_views: 0, leads: 60 } },
        window: "maximum",
        lifetime: { impressions: 300000, clicks: 4500, funnel: {} },
        campaignDetail: { ...ACTIVE, objective: "OUTCOME_LEADS" },
        dailyTrend: {},
      },
      {},
    );
    expect(instant.funnel.stages.map((s) => s.key)).toEqual(["impressions", "clicks", "leads"]);
  });

  it("attaches result_rate_benchmark from the industry CVR for the rate KPI badge", () => {
    const d = buildDiagnosis(
      {
        current: { impressions: 50000, clicks: 750, conversions: 60, spend: 60000, funnel: { leads: 60 } },
        window: "maximum",
        lifetime: { impressions: 300000, clicks: 4500, funnel: {} },
        campaignDetail: { ...ACTIVE, objective: "OUTCOME_LEADS" },
        dailyTrend: {},
      },
      { industry_benchmark: { cvr: 0.12, source: "WordStream (2025)", confidence: "moderate" } },
    );
    expect(d.result_rate_benchmark.value).toBe(0.12);
    expect(d.result_rate_benchmark.source).toBe("WordStream (2025)");
  });

  it("scores a traffic campaign on landing page views", () => {
    const fresh = {
      last7Days: { impressions: 50000, clicks: 750, spend: 30000, funnel: { landing_page_views: 600 } },
      lifetime: { impressions: 300000, clicks: 4500, spend: 180000, funnel: { landing_page_views: 3600 } },
      campaignDetail: { ...ACTIVE, objective: "OUTCOME_TRAFFIC" },
      dailyTrend: {},
    };
    const d = buildDiagnosis(fresh, {});
    expect(d.objective_profile.key).toBe("traffic");
    expect(d.funnel.stages.map((s) => s.key)).toEqual(["impressions", "clicks", "landing_page_views"]);
    expect(d.economics.results).toBe(600);
    expect(d.economics.cpa_cents).toBe(50); // $300 / 600 = $0.50
  });

  it("treats awareness as shallow (impression volume, no click requirement)", () => {
    const fresh = {
      last7Days: { impressions: 50000, clicks: 5, reach: 40000, spend: 200, funnel: {} },
      lifetime: { impressions: 50000, clicks: 5, reach: 40000, spend: 200, funnel: {} },
      campaignDetail: { ...ACTIVE, objective: "OUTCOME_AWARENESS" },
      dailyTrend: {},
    };
    const d = buildDiagnosis(fresh, {});
    expect(d.status).toBe("ok"); // not "data_insufficient" despite only 5 clicks
    expect(d.objective_profile.key).toBe("awareness");
    expect(d.funnel.stages.map((s) => s.key)).toEqual(["impressions", "reach"]);
    expect(d.economics.results).toBe(40000); // reach is the result
    expect(d.funnel.cvr).toBeNull(); // no conversion rate for awareness
  });

  it("still scores a sales campaign on the full ecom funnel with ROAS", () => {
    const fresh = {
      last7Days: {
        impressions: 50000, clicks: 750, conversions: 30, spend: 600, roas: 2.5,
        funnel: { landing_page_views: 600, add_to_carts: 90, initiate_checkouts: 45, purchases: 30 },
      },
      lifetime: { impressions: 300000, clicks: 4500, conversions: 180, funnel: {} },
      campaignDetail: { ...ACTIVE, objective: "OUTCOME_SALES" },
      dailyTrend: {},
    };
    const d = buildDiagnosis(fresh, { margin_pct: 0.5 });
    expect(d.objective_profile.key).toBe("sales");
    expect(d.funnel.stages.length).toBe(6);
    expect(d.economics.revenue).toBe(true);
    expect(d.economics.roas).toBe(2.5);
    expect(d.economics.profitable).toBe(true); // 2.5 >= breakeven 2.0
  });
});
