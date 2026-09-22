/**
 * A plan exists in two shapes. A reader that knows only one reports "not set" on half
 * the plans in the database, which for drift detection means silently never firing.
 */
import { describe, it, expect } from "vitest";
import { planCampaignBidStrategy, planAdSetBidStrategy, labelBidStrategy } from "../planBidStrategy";

describe("planCampaignBidStrategy", () => {
  it("reads the v4 campaign shape", () => {
    expect(planCampaignBidStrategy({ campaign: { bid_strategy: "COST_CAP" } })).toBe("COST_CAP");
  });

  it("falls back to the flat top-level shape push also reads", () => {
    expect(planCampaignBidStrategy({ bid_strategy: "LOWEST_COST_WITH_BID_CAP" })).toBe("LOWEST_COST_WITH_BID_CAP");
  });

  it("falls back to the ad sets, which is where real plans actually record it", () => {
    // ⚠️ Verified against all five live plans: campaign.bid_strategy was null on every
    // one and each nested ad set carried the value. Meta reports it at CAMPAIGN level
    // under CBO, so without this the detector could never fire on a real campaign.
    const pd = { campaigns: [{ ad_sets: [{ meta_adset_id: "as1", bid_strategy: "LOWEST_COST_WITHOUT_CAP" }] }] };
    expect(planCampaignBidStrategy(pd)).toBe("LOWEST_COST_WITHOUT_CAP");
  });

  it("refuses to guess when the ad sets disagree", () => {
    // Different strategies per ad set express no single campaign-level intent, and
    // picking one would report a change against a number nobody asked for.
    const pd = { campaigns: [{ ad_sets: [
      { meta_adset_id: "as1", bid_strategy: "LOWEST_COST_WITHOUT_CAP" },
      { meta_adset_id: "as2", bid_strategy: "COST_CAP" },
    ] }] };
    expect(planCampaignBidStrategy(pd)).toBeNull();
  });

  it("prefers an explicit campaign-level value over the ad sets", () => {
    const pd = {
      campaign: { bid_strategy: "COST_CAP" },
      campaigns: [{ ad_sets: [{ meta_adset_id: "as1", bid_strategy: "LOWEST_COST_WITHOUT_CAP" }] }],
    };
    expect(planCampaignBidStrategy(pd)).toBe("COST_CAP");
  });

  it("returns null when the plan records none", () => {
    expect(planCampaignBidStrategy({ campaigns: [] })).toBeNull();
    expect(planCampaignBidStrategy(null)).toBeNull();
  });
});

describe("planAdSetBidStrategy", () => {
  it("reads the nested v5 shape", () => {
    const pd = { campaigns: [{ ad_sets: [{ meta_adset_id: "as1", bid_strategy: "COST_CAP" }] }] };
    expect(planAdSetBidStrategy(pd, "as1")).toBe("COST_CAP");
  });

  it("reads the legacy flat ad_sets array", () => {
    const pd = { ad_sets: [{ meta_adset_id: "as9", bid_strategy: "COST_CAP" }] };
    expect(planAdSetBidStrategy(pd, "as9")).toBe("COST_CAP");
  });

  it("returns null for an ad set the plan does not know", () => {
    const pd = { campaigns: [{ ad_sets: [{ meta_adset_id: "as1", bid_strategy: "COST_CAP" }] }] };
    expect(planAdSetBidStrategy(pd, "as2")).toBeNull();
  });
});

describe("labelBidStrategy", () => {
  // ⚠️ META'S CURRENT NAMES, NOT THE OLD ONES. Telling an owner their bid strategy is
  // "Lowest cost" when their own Ads Manager says "Highest volume" makes them work out
  // which of the two is wrong. Blot had three different sets of these.
  it("uses the words Ads Manager uses today", () => {
    expect(labelBidStrategy("LOWEST_COST_WITHOUT_CAP")).toBe("Highest volume");
    expect(labelBidStrategy("COST_CAP")).toBe("Cost per result goal");
    expect(labelBidStrategy("LOWEST_COST_WITH_BID_CAP")).toBe("Bid cap");
    expect(labelBidStrategy("LOWEST_COST_WITH_MIN_ROAS")).toBe("ROAS goal");
  });

  it("passes an unknown code through rather than inventing a name for it", () => {
    expect(labelBidStrategy("SOMETHING_NEW")).toBe("SOMETHING_NEW");
    expect(labelBidStrategy(null)).toBe("not set");
  });
});
