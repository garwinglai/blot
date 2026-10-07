import { describe, it, expect, vi, beforeEach } from "vitest";

// Capture what gets upserted without touching a DB.
const upsertSpy = vi.fn();
vi.mock("../upsertRows", () => ({
  upsertCoreMetrics: (client, rows) => upsertSpy(client, rows),
}));

const logSpy = vi.fn();
vi.mock("@/lib/utils/eventLog", () => ({ logEvent: (e) => logSpy(e) }));

import { buildLedgerRows, persistCampaignLedger } from "../persistLedger";

const rowFull = {
  dateStart: "2026-07-01",
  campaignId: "camp_1",
  spend: 5000,
  impressions: 1000,
  clicks: 40,
  ctr: 4,
  cpc: 125,
  cpm: 5000,
  frequency: 1.2,
  actions: [{ action_type: "purchase", value: "3" }],
  actionValues: [{ action_type: "purchase", value: "150.00" }],
  purchaseRoas: [{ value: "3.0" }],
};
const rowNoDate = { campaignId: "camp_1", spend: 999 }; // dropped — undated
const rowNoCampaignId = { dateStart: "2026-07-02", spend: 2000, impressions: 500, clicks: 10, actions: [] };

describe("buildLedgerRows", () => {
  it("maps raw daily insights to campaign_metrics_daily rows via the shared transform", () => {
    const rows = buildLedgerRows({ dailyRaw: [rowFull], userId: "u1", metaCampaignId: "camp_1" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      user_id: "u1",
      date: "2026-07-01",
      entity_type: "campaign",
      entity_id: "camp_1",
      campaign_id: "camp_1",
      spend_cents: 5000,
      impressions: 1000,
      clicks: 40,
      conversions: 3,
      purchases: 3,
      conversion_value_cents: 15000,
      roas: 3,
    });
  });

  it("drops undated rows (a ledger fact must be dated)", () => {
    const rows = buildLedgerRows({ dailyRaw: [rowFull, rowNoDate], userId: "u1", metaCampaignId: "camp_1" });
    expect(rows).toHaveLength(1);
    expect(rows[0].date).toBe("2026-07-01");
  });

  it("backfills campaign_id and entity_id from the queried id when Meta omits them", () => {
    const rows = buildLedgerRows({ dailyRaw: [rowNoCampaignId], userId: "u1", metaCampaignId: "camp_1" });
    expect(rows).toHaveLength(1);
    expect(rows[0].entity_id).toBe("camp_1");
    expect(rows[0].campaign_id).toBe("camp_1");
    expect(rows[0].conversions).toBe(0);
  });

  it("returns [] for empty or missing input", () => {
    expect(buildLedgerRows({ dailyRaw: [], userId: "u1" })).toEqual([]);
    expect(buildLedgerRows({ dailyRaw: undefined, userId: "u1" })).toEqual([]);
  });

  // The grains that make a move measurable: measureActionOutcomes judges an action
  // against its OWN entity's daily rows, and most moves target an ad or an ad set.
  it("writes ad-set and ad grain alongside the campaign, each keyed to its own entity", () => {
    const rows = buildLedgerRows({
      dailyRaw: [rowFull],
      adSetDailyRaw: [{ dateStart: "2026-07-01", campaignId: "camp_1", adsetId: "set_1", spend: 3000, impressions: 600, clicks: 20, actions: [] }],
      adDailyRaw: [{ dateStart: "2026-07-01", campaignId: "camp_1", adsetId: "set_1", adId: "ad_1", spend: 1500, impressions: 300, clicks: 12, actions: [] }],
      userId: "u1",
      metaCampaignId: "camp_1",
    });
    expect(rows).toHaveLength(3);
    const byType = Object.fromEntries(rows.map((r) => [r.entity_type, r]));
    expect(byType.campaign.entity_id).toBe("camp_1");
    expect(byType.adset.entity_id).toBe("set_1");
    expect(byType.ad.entity_id).toBe("ad_1");
    // Every grain stays joinable back to its campaign.
    expect(rows.every((r) => r.campaign_id === "camp_1")).toBe(true);
    expect(byType.ad.adset_id).toBe("set_1");
  });

  it("never files an id-less ad or ad-set row under the campaign id", () => {
    // Defaulting these to the queried campaign would corrupt every later read of that entity.
    const rows = buildLedgerRows({
      adSetDailyRaw: [{ dateStart: "2026-07-01", spend: 100, actions: [] }],
      adDailyRaw: [{ dateStart: "2026-07-01", spend: 100, actions: [] }],
      userId: "u1",
      metaCampaignId: "camp_1",
    });
    expect(rows).toEqual([]);
  });

  it("dedupes on the table's unique key so one repeat can't reject the whole batch", () => {
    const dup = { dateStart: "2026-07-01", campaignId: "camp_1", adsetId: "set_1", adId: "ad_1", spend: 100, actions: [] };
    const rows = buildLedgerRows({
      adDailyRaw: [dup, { ...dup, spend: 900 }],
      userId: "u1",
      metaCampaignId: "camp_1",
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].spend_cents).toBe(900); // last write wins
  });
});

describe("persistCampaignLedger", () => {
  beforeEach(() => upsertSpy.mockClear());

  it("no-ops (returns 0, no upsert) when inputs are missing or empty", async () => {
    expect(await persistCampaignLedger({ adminClient: null, userId: "u1", fresh: { dailyRaw: [rowFull] } })).toBe(0);
    expect(await persistCampaignLedger({ adminClient: {}, userId: "u1", fresh: null })).toBe(0);
    expect(await persistCampaignLedger({ adminClient: {}, userId: "u1", fresh: { dailyRaw: [] } })).toBe(0);
    expect(upsertSpy).not.toHaveBeenCalled();
  });

  it("upserts the built rows and returns the count", async () => {
    const admin = { tag: "admin" };
    const n = await persistCampaignLedger({
      adminClient: admin,
      userId: "u1",
      metaCampaignId: "camp_1",
      fresh: { dailyRaw: [rowFull, rowNoDate, rowNoCampaignId] },
    });
    expect(n).toBe(2); // rowNoDate dropped
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    const [client, rows] = upsertSpy.mock.calls[0];
    expect(client).toBe(admin);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.entity_type === "campaign" && r.date)).toBe(true);
  });

  it("a rejected write is logged and counts as 0 rows, never a throw", async () => {
    logSpy.mockClear();
    upsertSpy.mockResolvedValueOnce({ written: 0, error: "null value in column \"entity_id\"" });
    const n = await persistCampaignLedger({ adminClient: {}, userId: "u1", metaCampaignId: "camp_1", fresh: { dailyRaw: [rowFull] } });
    expect(n).toBe(0);
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy.mock.calls[0][0]).toMatchObject({ level: "error", eventType: "ledger.write_failed", userId: "u1" });
  });
});
