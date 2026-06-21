import { describe, it, expect } from "vitest";
import { buildDiagnosis } from "../buildDiagnosis";

describe("buildDiagnosis — selected window", () => {
  it("diagnoses on fresh.current (the selected window), not last_7d or lifetime", () => {
    const fresh = {
      current: { impressions: 5000, clicks: 100, conversions: 5, spend: 50000, roas: 1.5, funnel: { purchases: 5 } },
      lifetime: { impressions: 300000, clicks: 4500, conversions: 200, funnel: {} },
      last7Days: { impressions: 999, clicks: 30, funnel: {} },
      campaignDetail: { effectiveStatus: "ACTIVE", objective: "OUTCOME_SALES" },
      dailyTrend: {},
      window: "last_30d",
    };
    const d = buildDiagnosis(fresh, {});
    expect(d.status).toBe("ok");
    expect(d.window.source).toBe("last_30d");
    expect(d.campaign.impressions).toBe(5000); // current window
    expect(d.economics.cpa_cents).toBe(10000); // $500 / 5 = $100
  });

  it("returns no_data (NOT lifetime) when the selected window had no delivery", () => {
    // Regression: a dormant window used to silently fall back to lifetime, so
    // every "Last X days" showed all-time numbers mislabeled as the window.
    const fresh = {
      current: null, // window fetched, but no row → no delivery in window
      window: "last_7d",
      lifetime: { impressions: 300000, clicks: 4500, conversions: 200, funnel: {} },
      last7Days: { impressions: 0, clicks: 0, funnel: {} },
      campaignDetail: { effectiveStatus: "ACTIVE", objective: "OUTCOME_SALES" },
      dailyTrend: {},
    };
    const d = buildDiagnosis(fresh, {});
    expect(d.status).toBe("no_data");
    expect(d.window.source).toBe("last_7d");
  });

  it("returns no_data when the selected window row is all zeros (Meta zero-fill)", () => {
    const fresh = {
      current: { impressions: 0, clicks: 0, spend: 0, conversions: 0, funnel: {} },
      window: "last_30d",
      lifetime: { impressions: 300000, clicks: 4500, conversions: 200, funnel: {} },
      campaignDetail: { effectiveStatus: "PAUSED", objective: "OUTCOME_SALES" },
      dailyTrend: {},
    };
    expect(buildDiagnosis(fresh, {}).status).toBe("no_data");
  });

  it("falls back to the legacy window pick when fresh.current is absent", () => {
    const fresh = {
      lifetime: { impressions: 300000, clicks: 4500, conversions: 200, funnel: {} },
      last7Days: { impressions: 50000, clicks: 750, conversions: 30, spend: 60000, funnel: { purchases: 30 } },
      campaignDetail: { effectiveStatus: "ACTIVE", objective: "OUTCOME_SALES" },
      dailyTrend: {},
    };
    const d = buildDiagnosis(fresh, {});
    expect(d.campaign.impressions).toBe(50000); // last_7d, the legacy recent pick
  });
});
