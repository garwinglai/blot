import { describe, it, expect } from "vitest";
import { buildBidStrategyUpdate } from "../planEditTransforms";

const v5 = (campaignExtra = {}) => ({ campaigns: [{ ad_sets: [{ name: "A" }], ...campaignExtra }], pixel_id: "px1" });
const apply = (plan, partial) => ({ ...plan, ...partial });
const camp = (plan) => plan.campaigns[0];

describe("buildBidStrategyUpdate — bid strategy is CAMPAIGN-level (what push reads)", () => {
  it("automatic clears any cap amount + Blot rationale", () => {
    const plan = v5({ bid_strategy: "COST_CAP", bid_amount_cents: 3000, bid_rationale: "old" });
    const next = apply(plan, buildBidStrategyUpdate(plan, "LOWEST_COST_WITHOUT_CAP"));
    expect(camp(next).bid_strategy).toBe("LOWEST_COST_WITHOUT_CAP");
    expect(camp(next).bid_amount_cents).toBeNull();
    expect(camp(next).bid_rationale).toBeNull();
  });

  it("cost cap stores the amount at the campaign, not the ad sets", () => {
    const plan = v5();
    const next = apply(plan, buildBidStrategyUpdate(plan, "COST_CAP", 3000));
    expect(camp(next).bid_strategy).toBe("COST_CAP");
    expect(camp(next).bid_amount_cents).toBe(3000);
    expect(camp(next).ad_sets[0].bid_strategy).toBeUndefined(); // NOT on the ad set
  });

  it("bid cap (LOWEST_COST_WITH_BID_CAP) stores the amount too", () => {
    const plan = v5();
    const next = apply(plan, buildBidStrategyUpdate(plan, "LOWEST_COST_WITH_BID_CAP", 1000));
    expect(camp(next).bid_strategy).toBe("LOWEST_COST_WITH_BID_CAP");
    expect(camp(next).bid_amount_cents).toBe(1000);
  });

  it("a cap strategy with no valid amount degrades to automatic", () => {
    const plan = v5();
    const next = apply(plan, buildBidStrategyUpdate(plan, "COST_CAP", 0));
    expect(camp(next).bid_strategy).toBe("LOWEST_COST_WITHOUT_CAP");
    expect(camp(next).bid_amount_cents).toBeNull();
  });

  it("flat-shape plans (no campaigns[]) write bid at the plan top level", () => {
    const flat = { ad_sets: [{ name: "A" }], pixel_id: "px1" };
    const next = apply(flat, buildBidStrategyUpdate(flat, "COST_CAP", 2000));
    expect(next.bid_strategy).toBe("COST_CAP");
    expect(next.bid_amount_cents).toBe(2000);
  });
});
