import { describe, it, expect } from "vitest";
import { buildBidStrategyUpdate } from "../planEditTransforms";
import { getAdSets } from "../adSetAccessors";

const v5 = (adSets) => ({ campaigns: [{ ad_sets: adSets }], pixel_id: "px1" });
const apply = (plan, partial) => ({ ...plan, ...partial });
const firstAdSet = (plan) => getAdSets(plan)[0];

describe("buildBidStrategyUpdate — bid strategy across every ad set", () => {
  it("automatic clears any cap amount", () => {
    const plan = v5([{ name: "A", bid_strategy: "COST_CAP", bid_amount_cents: 3000 }]);
    const next = apply(plan, buildBidStrategyUpdate(plan, "LOWEST_COST_WITHOUT_CAP"));
    expect(firstAdSet(next).bid_strategy).toBe("LOWEST_COST_WITHOUT_CAP");
    expect(firstAdSet(next).bid_amount_cents).toBeNull();
  });

  it("cost cap stores the amount in cents", () => {
    const plan = v5([{ name: "A" }, { name: "B" }]);
    const next = apply(plan, buildBidStrategyUpdate(plan, "COST_CAP", 3000));
    for (const a of getAdSets(next)) {
      expect(a.bid_strategy).toBe("COST_CAP");
      expect(a.bid_amount_cents).toBe(3000);
    }
  });

  it("bid cap (LOWEST_COST_WITH_BID_CAP) stores the amount too", () => {
    const plan = v5([{ name: "A" }]);
    const next = apply(plan, buildBidStrategyUpdate(plan, "LOWEST_COST_WITH_BID_CAP", 1000));
    expect(firstAdSet(next).bid_strategy).toBe("LOWEST_COST_WITH_BID_CAP");
    expect(firstAdSet(next).bid_amount_cents).toBe(1000);
  });

  it("a cap strategy with no valid amount degrades to automatic (never an amount-less cap)", () => {
    const plan = v5([{ name: "A" }]);
    const next = apply(plan, buildBidStrategyUpdate(plan, "COST_CAP", 0));
    expect(firstAdSet(next).bid_strategy).toBe("LOWEST_COST_WITHOUT_CAP");
    expect(firstAdSet(next).bid_amount_cents).toBeNull();
  });

  it("an unknown strategy falls back to automatic", () => {
    const plan = v5([{ name: "A" }]);
    const next = apply(plan, buildBidStrategyUpdate(plan, "BOGUS", 500));
    expect(firstAdSet(next).bid_strategy).toBe("LOWEST_COST_WITHOUT_CAP");
    expect(firstAdSet(next).bid_amount_cents).toBeNull();
  });
});
