/**
 * Widening a thin 14-day read to lifetime asks Meta only for the windowed half again, and ends
 * up exactly where a lifetime fetch from scratch would.
 */
import { describe, it, expect, vi } from "vitest";

const calls = [];
const preset = (o = {}) => o.datePreset || "none";
const insightRow = (o) => ({ dateStart: "2026-10-01", dateStop: "2026-10-27", impressions: 1000, clicks: 40, inlineLinkClicks: 30, reach: 800, spend: preset(o) === "maximum" ? 90000 : 12000, actions: [] });

vi.mock("@/services/meta/insights", async (orig) => ({
  ...(await orig()),
  getInsightsWithBreakdowns: vi.fn(async (_t, _id, o) => { calls.push(`insights:${o.level || "campaign"}:${preset(o)}`); return { data: [insightRow(o)] }; }),
  getDailyInsights: vi.fn(async (_t, _id, o) => { calls.push(`daily:${preset(o)}`); return { data: [{ ...insightRow(o), dateStart: preset(o) === "maximum" ? "2026-08-01" : "2026-10-15" }] }; }),
  getInsightsByAsset: vi.fn(async (_t, _id, kind, o) => { calls.push(`asset:${kind}:${preset(o)}`); return { data: [] }; }),
}));
vi.mock("@/services/meta/campaigns", () => ({
  getCampaign: vi.fn(async () => { calls.push("campaign"); return null; }),
  getAdAccountSpendingStatus: vi.fn(async () => null),
}));
vi.mock("@/services/meta/adsets", () => ({ getAdSets: vi.fn(async (_t, _id, o) => { calls.push(`adsets:${preset(o)}`); return []; }) }));
vi.mock("@/services/meta/ads", () => ({ getAdsByCampaign: vi.fn(async (_t, _id, o) => { calls.push(`ads:${preset(o)}`); return []; }) }));

const { fetchFreshCampaignData, widenToLifetime } = await import("../fetchFreshData");

describe("widenToLifetime", () => {
  it("matches a lifetime fetch from scratch while asking Meta for only the windowed half", async () => {
    calls.length = 0;
    const fromScratch = await fetchFreshCampaignData("t", "C1");
    const scratchCalls = calls.length;

    calls.length = 0;
    const recent = await fetchFreshCampaignData("t", "C1", { window: "last_14d" });
    calls.length = 0;
    const widened = await widenToLifetime("t", "C1", recent);

    expect(widened).toEqual(fromScratch);
    expect(calls.sort()).toEqual(["ads:maximum", "adsets:maximum", "asset:body_asset:maximum", "asset:title_asset:maximum", "daily:maximum"]);
    expect(calls.length).toBeLessThan(scratchCalls);
  });

  it("gives up cleanly with nothing to widen", async () => {
    expect(await widenToLifetime("t", "C1", null)).toBeNull();
  });
});
