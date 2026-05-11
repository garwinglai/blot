import { describe, it, expect, vi, beforeEach } from "vitest";

const fetchCampaignsMock = vi.fn();
const fetchAdsetsMock = vi.fn();
const fetchAdsMock = vi.fn();

vi.mock("@/services/meta/campaigns/deltaPoll", () => ({
  fetchCampaignsUpdatedSince: (...a) => fetchCampaignsMock(...a),
}));
vi.mock("@/services/meta/adsets/deltaPoll", () => ({
  fetchAdsetsUpdatedSince: (...a) => fetchAdsetsMock(...a),
}));
vi.mock("@/services/meta/ads/deltaPoll", () => ({
  fetchAdsUpdatedSince: (...a) => fetchAdsMock(...a),
}));

import { runDeltaPoll, shouldRunDeltaPoll, IDLE_GAP_THRESHOLD_MS, __test__ } from "../metaDeltaPoll";

describe("shouldRunDeltaPoll", () => {
  const NOW = 1_000_000_000_000;
  it("returns false when no lastUserMessageAt", () => {
    expect(shouldRunDeltaPoll({ lastUserMessageAt: null, now: NOW })).toBe(false);
  });

  it("returns false when gap is below threshold", () => {
    const recent = new Date(NOW - 5 * 60 * 1000).toISOString(); // 5 min ago
    expect(shouldRunDeltaPoll({ lastUserMessageAt: recent, now: NOW })).toBe(false);
  });

  it("returns true when gap exceeds threshold (30 min default)", () => {
    const old = new Date(NOW - 31 * 60 * 1000).toISOString();
    expect(shouldRunDeltaPoll({ lastUserMessageAt: old, now: NOW })).toBe(true);
  });

  it("respects custom threshold", () => {
    const old = new Date(NOW - 6 * 60 * 1000).toISOString();
    expect(shouldRunDeltaPoll({ lastUserMessageAt: old, now: NOW, thresholdMs: 5 * 60 * 1000 })).toBe(true);
  });

  it("returns false on invalid date string", () => {
    expect(shouldRunDeltaPoll({ lastUserMessageAt: "not-a-date", now: NOW })).toBe(false);
  });
});

describe("__test__ helpers", () => {
  it("fingerprint is stable across key order", () => {
    const a = { id: "1", status: "ACTIVE", name: "x" };
    const b = { name: "x", status: "ACTIVE", id: "1" };
    expect(__test__.fingerprint(a, ["id", "status"]))
      .toBe(__test__.fingerprint(b, ["id", "status"]));
  });

  it("fingerprint differs when a tracked field changes", () => {
    const a = { id: "1", status: "ACTIVE" };
    const b = { id: "1", status: "PAUSED" };
    expect(__test__.fingerprint(a, ["id", "status"]))
      .not.toBe(__test__.fingerprint(b, ["id", "status"]));
  });

  it("fingerprint serializes nested objects stably", () => {
    const a = { id: "1", attribution_spec: { window: "7d_click" } };
    const b = { id: "1", attribution_spec: { window: "7d_click" } };
    expect(__test__.fingerprint(a, ["id", "attribution_spec"]))
      .toBe(__test__.fingerprint(b, ["id", "attribution_spec"]));
  });

  it("maxUpdatedTimeUnixSec returns null on empty", () => {
    expect(__test__.maxUpdatedTimeUnixSec([])).toBeNull();
    expect(__test__.maxUpdatedTimeUnixSec(null)).toBeNull();
  });

  it("maxUpdatedTimeUnixSec returns max as Unix seconds", () => {
    const rows = [
      { id: "1", updated_time: "2026-05-01T00:00:00Z" },
      { id: "2", updated_time: "2026-05-08T12:00:00Z" }, // newest
      { id: "3", updated_time: "2026-04-01T00:00:00Z" },
    ];
    const expected = Math.floor(new Date("2026-05-08T12:00:00Z").getTime() / 1000);
    expect(__test__.maxUpdatedTimeUnixSec(rows)).toBe(expected);
  });

  it("LOOKBACK_BUFFER_SEC is 60", () => {
    expect(__test__.LOOKBACK_BUFFER_SEC).toBe(60);
  });
});

describe("runDeltaPoll", () => {
  beforeEach(() => {
    fetchCampaignsMock.mockReset();
    fetchAdsetsMock.mockReset();
    fetchAdsMock.mockReset();
  });

  it("skips when no Meta connection", async () => {
    const r = await runDeltaPoll({ accessToken: null, adAccountId: "act_1", cacheUpdates: {} });
    expect(r.skipped).toBe(true);
    expect(r.reason).toBe("no_meta_connection");
  });

  it("skips when all 3 levels fail", async () => {
    fetchCampaignsMock.mockRejectedValueOnce(new Error("network"));
    fetchAdsetsMock.mockRejectedValueOnce(new Error("network"));
    fetchAdsMock.mockRejectedValueOnce(new Error("network"));
    const r = await runDeltaPoll({
      accessToken: "tok", adAccountId: "act_1",
      cacheUpdates: {}, bookmarks: { campaigns_updated_at_unix_s: 1000, adsets_updated_at_unix_s: 1000, ads_updated_at_unix_s: 1000 },
    });
    expect(r.skipped).toBe(true);
    expect(r.reason).toBe("all_levels_failed");
  });

  it("returns changed=false when all 3 levels return empty", async () => {
    fetchCampaignsMock.mockResolvedValueOnce({ data: [], paging: null });
    fetchAdsetsMock.mockResolvedValueOnce({ data: [], paging: null });
    fetchAdsMock.mockResolvedValueOnce({ data: [], paging: null });
    const cacheUpdates = {};
    const r = await runDeltaPoll({
      accessToken: "tok", adAccountId: "act_1",
      cacheUpdates, bookmarks: { campaigns_updated_at_unix_s: 1000, adsets_updated_at_unix_s: 1000, ads_updated_at_unix_s: 1000 },
    });
    expect(r.skipped).toBe(false);
    expect(r.changed).toBe(false);
    expect(r.changed_counts).toEqual({ campaigns: 0, adsets: 0, ads: 0 });
    expect(cacheUpdates.meta_relevance).toBeUndefined();
    expect(cacheUpdates.meta_bookmarks).toBeUndefined();
  });

  it("invalidates meta_relevance + advances bookmarks when changes detected", async () => {
    fetchCampaignsMock.mockResolvedValueOnce({
      data: [{ id: "c1", status: "PAUSED", updated_time: "2026-05-08T12:00:00Z" }],
    });
    fetchAdsetsMock.mockResolvedValueOnce({ data: [] });
    fetchAdsMock.mockResolvedValueOnce({
      data: [{ id: "a1", adset_id: "as1", updated_time: "2026-05-08T13:00:00Z" }],
    });
    const cacheUpdates = {};
    const r = await runDeltaPoll({
      accessToken: "tok", adAccountId: "act_1",
      cacheUpdates, bookmarks: { campaigns_updated_at_unix_s: 1000, adsets_updated_at_unix_s: 1000, ads_updated_at_unix_s: 1000 },
    });
    expect(r.changed).toBe(true);
    expect(r.changed_counts).toEqual({ campaigns: 1, adsets: 0, ads: 1 });

    expect(cacheUpdates.meta_relevance).toBeNull();      // explicitly invalidated
    expect(cacheUpdates.past_meta_ad_sets).toBeNull();    // also bust loader cache
    expect(cacheUpdates.meta_bookmarks).toBeDefined();
    expect(cacheUpdates.meta_bookmarks.campaigns_updated_at_unix_s)
      .toBe(Math.floor(new Date("2026-05-08T12:00:00Z").getTime() / 1000));
    expect(cacheUpdates.meta_bookmarks.ads_updated_at_unix_s)
      .toBe(Math.floor(new Date("2026-05-08T13:00:00Z").getTime() / 1000));
    // adsets had no rows → bookmark stays at old value (1000)
    expect(cacheUpdates.meta_bookmarks.adsets_updated_at_unix_s).toBe(1000);
  });

  it("partial failure: 1 of 3 levels fails, others proceed", async () => {
    fetchCampaignsMock.mockResolvedValueOnce({
      data: [{ id: "c1", updated_time: "2026-05-08T12:00:00Z" }],
    });
    fetchAdsetsMock.mockRejectedValueOnce(new Error("rate limit"));
    fetchAdsMock.mockResolvedValueOnce({ data: [] });
    const cacheUpdates = {};
    const r = await runDeltaPoll({
      accessToken: "tok", adAccountId: "act_1",
      cacheUpdates, bookmarks: { campaigns_updated_at_unix_s: 1000, adsets_updated_at_unix_s: 1000, ads_updated_at_unix_s: 1000 },
    });
    expect(r.skipped).toBe(false);
    expect(r.changed).toBe(true);
    expect(r.failed_levels).toEqual(["adsets"]);
  });

  it("seeds bookmarks at now when missing on first poll", async () => {
    fetchCampaignsMock.mockResolvedValueOnce({ data: [] });
    fetchAdsetsMock.mockResolvedValueOnce({ data: [] });
    fetchAdsMock.mockResolvedValueOnce({ data: [] });
    const cacheUpdates = {};
    const r = await runDeltaPoll({
      accessToken: "tok", adAccountId: "act_1",
      cacheUpdates, bookmarks: null,    // no prior bookmarks
    });
    expect(r.skipped).toBe(false);
    expect(r.changed).toBe(false);
    // No invalidation when nothing changed (and no bookmarks were prior)
    expect(cacheUpdates.meta_bookmarks).toBeUndefined();
    // Verify the fetchers were called with NEAR `now - 60s` (within a few seconds)
    const args = fetchCampaignsMock.mock.calls[0];
    const passedSince = args[2];
    const expectedSince = Math.floor(Date.now() / 1000) - 60;
    expect(Math.abs(passedSince - expectedSince)).toBeLessThan(5);
  });
});
