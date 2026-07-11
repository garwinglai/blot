import { describe, it, expect } from "vitest";
import { transformCoreRow, transformBreakdownRow, transformFunnelRow } from "../transformMetrics";

// Realistic Meta insight shape (post-transform from insights.js)
const mockInsight = {
  dateStart: "2026-03-26",
  dateStop: "2026-03-26",
  campaignId: "camp_123",
  adsetId: "adset_456",
  adId: "ad_789",
  spend: 5000, // Already in cents from insights.js transform
  impressions: 10000,
  reach: 8000,
  clicks: 200,
  ctr: 2.0,
  cpc: 25, // cents
  cpm: 500, // cents
  frequency: 1.25,
  qualityRanking: "ABOVE_AVERAGE",
  engagementRateRanking: "AVERAGE",
  conversionRateRanking: null,
  actions: [
    { action_type: "purchase", value: "10" },
    { action_type: "lead", value: "5" },
    { action_type: "link_click", value: "180" },
    { action_type: "landing_page_view", value: "150" },
    { action_type: "add_to_cart", value: "20" },
    { action_type: "initiate_checkout", value: "8" },
    { action_type: "mobile_app_install", value: "12" },
    { action_type: "post_engagement", value: "340" },
  ],
  actionValues: [
    { action_type: "purchase", value: "750.50" },
  ],
  purchaseRoas: [{ value: "3.2" }],
  age: "25-34",
  gender: "female",
  publisherPlatform: "facebook",
  platformPosition: "feed",
  devicePlatform: "mobile",
  country: "US",
};

describe("transformCoreRow", () => {
  it("maps insight to campaign_metrics_daily row", () => {
    const row = transformCoreRow(mockInsight, "user_1", "ad");
    expect(row.user_id).toBe("user_1");
    expect(row.date).toBe("2026-03-26");
    expect(row.entity_type).toBe("ad");
    expect(row.entity_id).toBe("ad_789");
    expect(row.spend_cents).toBe(5000);
    expect(row.impressions).toBe(10000);
    expect(row.conversions).toBe(15); // 10 purchases + 5 leads
    expect(row.roas).toBeCloseTo(3.2);
    expect(row.quality_ranking).toBe("ABOVE_AVERAGE");
    // Result events for App / Engagement objectives — captured so those campaigns
    // can crystallize a real cost-per-result.
    expect(row.installs).toBe(12);
    expect(row.engagement).toBe(340);
  });

  it("handles missing fields gracefully", () => {
    const row = transformCoreRow({ dateStart: "2026-03-26" }, "user_1", "campaign");
    expect(row.spend_cents).toBe(0);
    expect(row.impressions).toBe(0);
    expect(row.conversions).toBe(0);
    expect(row.roas).toBe(0);
  });

  it("extracts conversion_value_cents from actionValues", () => {
    const row = transformCoreRow(mockInsight, "user_1", "ad");
    expect(row.conversion_value_cents).toBe(75050); // 750.50 * 100
  });
});

describe("transformBreakdownRow", () => {
  it("maps age breakdown", () => {
    const row = transformBreakdownRow(mockInsight, "user_1", "campaign", "age");
    expect(row.breakdown_type).toBe("age");
    expect(row.breakdown_value).toBe("25-34");
    expect(row.spend_cents).toBe(5000);
  });

  it("maps gender breakdown", () => {
    const row = transformBreakdownRow(mockInsight, "user_1", "campaign", "gender");
    expect(row.breakdown_value).toBe("female");
  });

  it("maps placement breakdown as combined string", () => {
    const row = transformBreakdownRow(mockInsight, "user_1", "campaign", "placement");
    expect(row.breakdown_value).toBe("facebook_feed");
  });

  it("maps device breakdown", () => {
    const row = transformBreakdownRow(mockInsight, "user_1", "campaign", "device");
    expect(row.breakdown_value).toBe("mobile");
  });

  it("returns null for missing breakdown value", () => {
    const row = transformBreakdownRow({ dateStart: "2026-03-26" }, "user_1", "campaign", "age");
    expect(row).toBeNull();
  });
});

describe("transformFunnelRow", () => {
  it("extracts funnel steps from actions array", () => {
    const row = transformFunnelRow(mockInsight, "user_1");
    expect(row.ad_id).toBe("ad_789");
    expect(row.impressions).toBe(10000);
    expect(row.link_clicks).toBe(180);
    expect(row.landing_page_views).toBe(150);
    expect(row.add_to_carts).toBe(20);
    expect(row.initiate_checkouts).toBe(8);
    expect(row.purchases).toBe(10);
  });

  it("computes conversion rates", () => {
    const row = transformFunnelRow(mockInsight, "user_1");
    expect(row.conversion_rates.click_rate).toBeCloseTo(0.018); // 180/10000
    expect(row.conversion_rates.lpv_rate).toBeCloseTo(0.833, 2); // 150/180
    expect(row.conversion_rates.atc_rate).toBeCloseTo(0.133, 2); // 20/150
  });

  it("handles missing actions gracefully", () => {
    const row = transformFunnelRow({ dateStart: "2026-03-26", impressions: 100, actions: [] }, "user_1");
    expect(row.link_clicks).toBe(0);
    expect(row.purchases).toBe(0);
    expect(row.conversion_rates.click_rate).toBe(0);
  });
});

// v5 Phase D — video + outbound funnel columns
// Note: 3-sec views come from `actions` array (action_type=video_view), not a
// top-level field. p95 stays at 0 — Meta does not expose p95 (only p25/50/75/100).
// Defensive handling per master §24 Risk #8.
const mockInsightV5Video = {
  ...mockInsight,
  actions: [
    ...mockInsight.actions,
    { action_type: "video_view", value: "8000" },
  ],
  videoThruplayWatchedActions: [{ action_type: "video_view", value: "1200" }],
  videoP25WatchedActions: [{ action_type: "video_view", value: "5000" }],
  videoP50WatchedActions: [{ action_type: "video_view", value: "3000" }],
  videoP75WatchedActions: [{ action_type: "video_view", value: "1800" }],
  outboundClicks: [{ action_type: "outbound_click", value: "175" }],
  uniqueOutboundClicks: [{ action_type: "outbound_click", value: "150" }],
};

describe("v5 funnel columns — transformCoreRow", () => {
  it("populates v5 columns from a video insight (3-sec from actions, p95 = 0)", () => {
    const row = transformCoreRow(mockInsightV5Video, "user_1", "ad");
    expect(row.video_3_sec_watched).toBe(8000);
    expect(row.video_thruplay_watched).toBe(1200);
    expect(row.video_p25_watched).toBe(5000);
    expect(row.video_p50_watched).toBe(3000);
    expect(row.video_p75_watched).toBe(1800);
    expect(row.video_p95_watched).toBe(0); // Meta does not expose p95
    expect(row.outbound_clicks).toBe(175);
    expect(row.unique_outbound_clicks).toBe(150);
  });

  it("static creative — all 6 video columns are 0, not null", () => {
    const row = transformCoreRow(mockInsight, "user_1", "ad");
    expect(row.video_3_sec_watched).toBe(0);
    expect(row.video_thruplay_watched).toBe(0);
    expect(row.video_p25_watched).toBe(0);
    expect(row.video_p50_watched).toBe(0);
    expect(row.video_p75_watched).toBe(0);
    expect(row.video_p95_watched).toBe(0);
    expect(row.outbound_clicks).toBe(0);
    expect(row.unique_outbound_clicks).toBe(0);
  });

  it("missing video arrays — fallback to 0", () => {
    const row = transformCoreRow({ dateStart: "2026-03-26" }, "user_1", "campaign");
    expect(row.video_3_sec_watched).toBe(0);
    expect(row.outbound_clicks).toBe(0);
    expect(row.video_p95_watched).toBe(0);
  });
});

describe("v5 funnel columns — transformFunnelRow", () => {
  it("populates v5 columns from a video insight", () => {
    const row = transformFunnelRow(mockInsightV5Video, "user_1");
    expect(row.video_3_sec_watched).toBe(8000);
    expect(row.video_thruplay_watched).toBe(1200);
    expect(row.video_p95_watched).toBe(0); // Meta does not expose p95
    expect(row.outbound_clicks).toBe(175);
    expect(row.unique_outbound_clicks).toBe(150);
  });

  it("static creative — all 6 video columns are 0, not null", () => {
    const row = transformFunnelRow(mockInsight, "user_1");
    expect(row.video_3_sec_watched).toBe(0);
    expect(row.outbound_clicks).toBe(0);
  });
});
