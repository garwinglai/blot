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
  it("says what each code means in words", () => {
    expect(labelBidStrategy("LOWEST_COST_WITHOUT_CAP")).toBe("Lowest cost (no cap)");
    expect(labelBidStrategy("COST_CAP")).toBe("Cost cap");
  });

  it("passes an unknown code through rather than inventing a name for it", () => {
    expect(labelBidStrategy("SOMETHING_NEW")).toBe("SOMETHING_NEW");
    expect(labelBidStrategy(null)).toBe("not set");
  });
});
