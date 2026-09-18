import { describe, it, expect } from "vitest";
import { deepMergePlanData, buildBudgetUpdate, buildBidStrategyUpdate } from "../planEditTransforms";
import { buildAdSetPixelUpdate, buildAdSetOptimizationEventUpdate } from "../adSetEditTransforms";
import { getAdSets } from "../adSetAccessors";

/**
 * The settings pages paint an edit before the server answers, by running the
 * SAME merge the PATCH route runs (/api/plans/[id] → deepMergePlanData).
 *
 * ⚠️ THESE PIN THAT THE SHORTCUT IS NOT A GUESS. If the optimistic result ever
 * differed from the merged result, the page would show one value and Meta would
 * be sent another — and it would look correct until launch.
 */
const merge = (plan, partial) => deepMergePlanData(plan, partial);

describe("an optimistic edit equals what the server would store", () => {
  it("holds for a budget change, which writes four fields at once", () => {
    const plan = { schedule: { duration_days: 14 }, budget_period: "daily", daily_budget_cents: 5000, budget_cents: 70000 };
    const next = merge(plan, buildBudgetUpdate(plan, { period: "lifetime", cents: 140000 }));
    expect(next.budget_period).toBe("lifetime");
    expect(next.lifetime_budget_cents).toBe(140000);
    expect(next.daily_budget_cents).toBe(10000);
    // Untouched siblings survive the merge — that is what makes a partial safe.
    expect(next.schedule.duration_days).toBe(14);
  });

  it("holds for a nested campaign field", () => {
    const plan = { campaigns: [{ objective: "OUTCOME_SALES", budget_level: "campaign" }] };
    const next = merge(plan, buildBidStrategyUpdate(plan, "COST_CAP", 3000));
    expect(next.campaigns[0].bid_strategy).toBe("COST_CAP");
    expect(next.campaigns[0].objective).toBe("OUTCOME_SALES");
  });

  // ⚠️ Arrays REPLACE rather than merge, which is exactly what ad set edits need:
  // a merged array would fuse the old ad set into the new one field by field.
  it("replaces the ad sets array rather than fusing it", () => {
    const plan = { ad_sets: [{ name: "A", pixel_id: "111" }, { name: "B" }] };
    const next = merge(plan, buildAdSetPixelUpdate(plan, 0, "999"));
    expect(getAdSets(next)[0]).toEqual({ name: "A", pixel_id: "999" });
    expect(getAdSets(next)[1]).toEqual({ name: "B" });
  });

  it("clears the fields an event change is required to clear", () => {
    const plan = { objective: "OUTCOME_SALES", ad_sets: [{ optimization_event: "PURCHASE", optimization_custom_event: "x" }] };
    const next = merge(plan, buildAdSetOptimizationEventUpdate(plan, 0, "ADD_TO_CART"));
    expect(getAdSets(next)[0].optimization_event).toBe("ADD_TO_CART");
    expect(getAdSets(next)[0].optimization_custom_event).toBeNull();
  });

  it("leaves the original plan untouched, so a failed save can roll back to it", () => {
    const plan = { campaigns: [{ objective: "OUTCOME_SALES" }] };
    const frozen = JSON.stringify(plan);
    merge(plan, buildBidStrategyUpdate(plan, "COST_CAP", 3000));
    expect(JSON.stringify(plan)).toBe(frozen);
  });
});
