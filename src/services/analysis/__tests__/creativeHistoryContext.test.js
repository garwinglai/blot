import { describe, it, expect, vi, beforeEach } from "vitest";

// What each live ad was testing comes from the one reader of launched ads; it has its own
// tests (services/metaAds/__tests__/loadLaunchedAds.test.js).
vi.mock("@/services/metaAds/loadLaunchedAds", () => ({ loadLaunchedAds: vi.fn() }));
vi.mock("@/services/metaAds/editSplits", async (orig) => ({ ...(await orig()), loadEditSplits: vi.fn(async () => new Map()) }));

import { buildCreativeHistoryContext } from "../creativeHistoryContext";
import { loadLaunchedAds } from "@/services/metaAds/loadLaunchedAds";
import { loadEditSplits } from "@/services/metaAds/editSplits";

// Spend rides in from the caller's LIVE Meta insights — campaign_metrics_daily holds
// campaign-grain rows only (verified against the live database), so it is not a source.
const ADS = [
  { id: "ad_1", name: "Winter promo", status: "ACTIVE", spend_cents: 20000, conversions: 6 },
  { id: "ad_2", name: "Imported ad", status: "ACTIVE", spend_cents: 0, conversions: 0 },
];
const launched = (over = {}) => ({
  meta_ad_id: "ad_1", source: "plan_launch", strategy: null,
  creative: { angle: "Problem-led", hook: "Still scrubbing pans?" }, ...over,
});

describe("buildCreativeHistoryContext", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reports the angle, hook and what the idea cost", async () => {
    loadLaunchedAds.mockResolvedValue([launched({ source: "chat_add" })]);
    const ctx = await buildCreativeHistoryContext({}, "u1", ADS);
    expect(ctx).toContain("angle: Problem-led");
    expect(ctx).toContain('hook: "Still scrubbing pans?"');
    expect(ctx).toContain("added mid-flight as a refresh");
    // 20000 cents over 6 conversions
    expect(ctx).toContain("spent $200.00, 6 results at $33.33 each");
    expect(loadLaunchedAds).toHaveBeenCalledWith({}, "u1", { metaAdIds: ["ad_1", "ad_2"] });
  });

  it("falls back to the angle stamped at launch when the draft is gone", async () => {
    loadLaunchedAds.mockResolvedValue([launched({ creative: null, strategy: { angle_label: "Washable saves real money" } })]);
    const ctx = await buildCreativeHistoryContext({}, "u1", [ADS[0]]);
    expect(ctx).toContain("angle: Washable saves real money");
  });

  it("flags thin spend so a weak read isn't mistaken for a verdict", async () => {
    loadLaunchedAds.mockResolvedValue([launched()]);
    const ctx = await buildCreativeHistoryContext({}, "u1", [{ ...ADS[0], spend_cents: 400, conversions: 0 }]);
    expect(ctx).toContain("too little spend to judge the idea");
  });

  it("still lists an ad with no genome rather than implying it was never tried", async () => {
    loadLaunchedAds.mockResolvedValue([]);
    const ctx = await buildCreativeHistoryContext({}, "u1", ADS);
    expect(ctx).toContain("Imported ad");
    expect(ctx).toContain("angle not recorded");
    expect(ctx).toContain("2 of these ads predate angle tracking");
  });

  it("splits an edited ad's money at the edit, naming what it said before", async () => {
    loadLaunchedAds.mockResolvedValue([launched()]);
    loadEditSplits.mockResolvedValueOnce(new Map([["ad_1", {
      edited_at: "2026-10-29T17:34:37Z", since: { spend_cents: 5000, conversions: 2 }, previous: { headline: "Still scrubbing?" },
    }]]));
    const ctx = await buildCreativeHistoryContext({}, "u1", [ADS[0]]);
    expect(ctx).toContain('edited Oct 29: $50.00, 2 results since with these words, $150.00, 4 before when it said "Still scrubbing?"');
  });

  it("says nothing when the campaign has no ads", async () => {
    expect(await buildCreativeHistoryContext({}, "u1", [])).toBe("");
    expect(loadLaunchedAds).not.toHaveBeenCalled();
  });
});
