/**
 * Campaign breakdown rows survive only when Meta returns campaign_id, which it does only when
 * asked at campaign level. Without it every row keyed null and was dropped, so the campaign-wide
 * split read empty in every analysis for two months.
 */
import { describe, it, expect, vi } from "vitest";

// Meta's behaviour: the id fields come back only for the level asked for.
const rowFor = (opts, extra) => ({
  dateStart: "2026-10-01", spend: 1000, impressions: 5000, actions: [],
  ...(opts.level === "campaign" ? { campaignId: "C1" } : {}),
  ...(opts.level === "adset" ? { adsetId: "AS1", campaignId: "C1" } : {}),
  ...extra,
});
vi.mock("@/services/meta/insights", async (orig) => ({
  ...(await orig()),
  getInsightsByAge: async (_t, _id, o) => ({ data: [rowFor(o, { age: "25-34" })] }),
  getInsightsByGender: async (_t, _id, o) => ({ data: [rowFor(o, { gender: "female" })] }),
  getInsightsByPlacement: async (_t, _id, o) => ({ data: [rowFor(o, { publisherPlatform: "facebook", platformPosition: "feed" })] }),
  getInsightsByDevice: async (_t, _id, o) => ({ data: [rowFor(o, { devicePlatform: "mobile_app" })] }),
  getInsightsByCountry: async (_t, _id, o) => ({ data: [rowFor(o, { country: "US" })] }),
  getInsightsByRegion: async (_t, _id, o) => ({ data: [rowFor(o, { region: "Texas" })] }),
}));

const { fetchCampaignBreakdownRows } = await import("../syncMetrics");

describe("fetchCampaignBreakdownRows", () => {
  it("keeps every campaign-wide split, keyed to the campaign", async () => {
    const rows = await fetchCampaignBreakdownRows("tok", "C1", "U1");
    const campaign = rows.filter((r) => r.entity_type === "campaign");
    expect(campaign.map((r) => r.breakdown_type).sort()).toEqual(["age", "device", "gender", "placement"]);
    expect(campaign.every((r) => r.entity_id === "C1")).toBe(true);
  });
});
