import { describe, it, expect } from "vitest";
import { buildOptimizationEventUpdate, buildObjectiveUpdate } from "../planEditTransforms";
import { buildAdSetOptimizationEventUpdate } from "../adSetEditTransforms";
import { getAdSets } from "../adSetAccessors";

/**
 * The review confirmation (conversion_event_confirmed_at) records that the owner
 * looked at their pixel and said which of its events counts as a purchase, a
 * lead, whatever this campaign optimises for. It is an answer about ONE event,
 * so it cannot outlive that event — otherwise the launch gate reads green while
 * the plan points Meta at a custom event chosen for a target that is gone.
 */
const CONFIRMED = {
  objective: "SALES",
  optimization_event: "PURCHASE",
  optimization_custom_event: "Lead | Try Free",
  conversion_event_confirmed_at: "2026-08-20T00:00:00Z",
  campaigns: [
    {
      objective: "OUTCOME_SALES",
      ad_sets: [
        { name: "Prospecting", optimization_event: "PURCHASE", optimization_custom_event: "Lead | Try Free" },
      ],
    },
  ],
};

const merged = (u) => ({ ...CONFIRMED, ...u });

describe("changing the optimization event re-prompts at review", () => {
  it("clears the confirmation when the plan-level event changes", () => {
    const u = buildOptimizationEventUpdate(CONFIRMED, "ADD_TO_CART");
    expect(u.optimization_event).toBe("ADD_TO_CART");
    expect(u.conversion_event_confirmed_at).toBe(null);
    expect(u.optimization_custom_event).toBe(null);
  });

  /**
   * ⚠️ A per-ad-set event change must clear the stamp too, not just an objective
   * change — otherwise an owner could confirm one event at Review, switch the ad
   * set to a different one, and the gate stays green telling Meta the wrong
   * thing counts as a sale.
   */
  it("clears the confirmation when ONE ad set's event changes", () => {
    const u = buildAdSetOptimizationEventUpdate(CONFIRMED, 0, "INITIATE_CHECKOUT");
    expect(u.conversion_event_confirmed_at).toBe(null);
    expect(u.optimization_custom_event).toBe(null);
    const adSet = getAdSets(merged(u))[0];
    expect(adSet.optimization_event).toBe("INITIATE_CHECKOUT");
    // The ad set's own custom pick goes too — it was made about PURCHASE.
    expect(adSet.optimization_custom_event).toBe(null);
  });

  it("still clears it on an objective change", () => {
    const u = buildObjectiveUpdate(CONFIRMED, "OUTCOME_LEADS");
    expect(u.conversion_event_confirmed_at).toBe(null);
    expect(u.optimization_custom_event).toBe(null);
  });
});
