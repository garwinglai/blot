/**
 * Turning an ad back on only does something to an ad paused on its own, in an ad set that runs.
 */
import { describe, it, expect } from "vitest";
import { guardRecommendations as guardWithDrops } from "../guard";

// The cards that survive; the drop log is tested on its own below.
const guardRecommendations = (...args) => guardWithDrops(...args).actions;

const facts = ({ ad = "PAUSED", adSet = "ACTIVE" } = {}) => ({
  status: "ok",
  campaign_state: "active",
  economics: {},
  ad_sets: [{ ref: "adset:0", id: "AS_1", effectiveStatus: adSet }],
  ads: [{ ref: "ad:0", id: "AD_1", name: "Glow Hero", adset_ref: "adset:0", effectiveStatus: ad }],
});
const rec = (target_ref = "ad:0") => ({
  action_type: "creative_rotation", target_ref, why: "ad:0 did $25 a sale against $41 now",
  change: { summary: "Turn Glow Hero back on" },
});

describe("guardRecommendations — creative_rotation", () => {
  it("keeps a card on a paused ad in a running ad set, anchored to the ad", () => {
    const out = guardRecommendations([rec()], facts(), "CAMP_1");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ entityType: "ad", entityId: "AD_1", actionType: "creative_rotation" });
    expect(out[0].proposedValue).toEqual({ summary: "Turn Glow Hero back on" });
    expect(out[0].reasoning).toContain("Glow Hero");
  });

  it("drops it when the ad set is paused, since the ad would still not deliver", () => {
    expect(guardRecommendations([rec()], facts({ ad: "ADSET_PAUSED", adSet: "PAUSED" }), "CAMP_1")).toHaveLength(0);
  });

  it("drops it on an ad that is already running, or on an ad set ref", () => {
    expect(guardRecommendations([rec()], facts({ ad: "ACTIVE" }), "CAMP_1")).toHaveLength(0);
    expect(guardRecommendations([rec("adset:0")], facts(), "CAMP_1")).toHaveLength(0);
  });

  // A judgment, not an impossibility: the owner sees the card with the fact on it and decides.
  it("keeps it on a campaign that is not delivering, and says so on the card", () => {
    const out = guardRecommendations([rec()], { ...facts(), campaign_state: "ended" }, "CAMP_1");
    expect(out).toHaveLength(1);
    expect(out[0].signalData.cautions).toEqual([{ kind: "not_running" }]);
  });
});
