import { describe, it, expect } from "vitest";
import { buildPlanEditPayload } from "../applyPlanEdit";

// A plan_data shape carrying two parallel ad-set trees (flat + nested), the way
// v5 plans do, so fan-out edits have to hit both.
function samplePlan() {
  return {
    objective: "OUTCOME_SALES",
    budget_cents: 5000,
    budget_period: "daily",
    optimization_event: "PURCHASE",
    aov_cents: 6000,
    economics: { aov_cents: 6000, margin_percent: 60 },
    test_structure: { angles_planned: 4, ad_count: 8, ads_per_angle: 2 },
    ad_sets: [{ name: "Broad", optimization_event: "PURCHASE", targeting: { advantage_audience: true } }],
    campaigns: [
      { objective: "OUTCOME_SALES", ad_sets: [{ name: "Cold", optimization_event: "PURCHASE", targeting: {} }] },
    ],
  };
}

describe("buildPlanEditPayload — flat fields (unchanged behavior)", () => {
  it("nests a flat field and sets its regenerate flags", () => {
    const { updates, regenerate } = buildPlanEditPayload({
      changes: [{ field: "budget_cents", new_value: 8000 }],
      planData: samplePlan(),
    });
    expect(updates.budget_cents).toBe(8000);
    expect(regenerate).toContain("budget");
  });

  it("nests dotted paths", () => {
    const { updates } = buildPlanEditPayload({
      changes: [{ field: "schedule.duration_days", new_value: 21 }],
      planData: samplePlan(),
    });
    expect(updates.schedule.duration_days).toBe(21);
  });
});

describe("buildPlanEditPayload — semantic field translation (chat ⇄ brief parity)", () => {
  it("region fans geo across every ad-set tree", () => {
    const { updates } = buildPlanEditPayload({
      changes: [{ field: "region", new_value: "CA" }],
      planData: samplePlan(),
    });
    expect(updates.ad_sets[0].targeting.geo_locations.countries).toEqual(["CA"]);
    expect(updates.campaigns[0].ad_sets[0].targeting.geo_locations.countries).toEqual(["CA"]);
  });

  it("optimization_event writes plan-level + every ad-set, with NO budget/goal regen", () => {
    const { updates, regenerate } = buildPlanEditPayload({
      changes: [{ field: "optimization_event", new_value: "ADD_TO_CART" }],
      planData: samplePlan(),
    });
    expect(updates.optimization_event).toBe("ADD_TO_CART");
    expect(updates.ad_sets[0].optimization_event).toBe("ADD_TO_CART");
    expect(updates.campaigns[0].ad_sets[0].optimization_event).toBe("ADD_TO_CART");
    // Must not recompute the event away via a budget/goal regen.
    expect(regenerate).not.toContain("budget");
    expect(regenerate).not.toContain("goal");
  });

  it("aov_cents mirrors to every persistence path the cascade reads", () => {
    const { updates } = buildPlanEditPayload({
      changes: [{ field: "aov_cents", new_value: 9000 }],
      planData: samplePlan(),
    });
    expect(updates.aov_cents).toBe(9000);
    expect(updates.economics.aov_cents).toBe(9000);
    expect(updates.source_inputs_snapshot.aov_cents).toBe(9000);
  });

  it("test_angles recomputes ads_per_angle, holding ad_count", () => {
    const { updates } = buildPlanEditPayload({
      changes: [{ field: "test_angles", new_value: 2 }],
      planData: samplePlan(),
    });
    expect(updates.test_structure.angles_planned).toBe(2);
    expect(updates.test_structure.ad_count).toBe(8); // unchanged
    expect(updates.test_structure.ads_per_angle).toBe(4); // 8 / 2
  });

  it("objective writes top-level + every campaign copy", () => {
    const { updates } = buildPlanEditPayload({
      changes: [{ field: "objective", new_value: "OUTCOME_LEADS" }],
      planData: samplePlan(),
    });
    expect(updates.objective).toBe("OUTCOME_LEADS");
    expect(updates.campaigns[0].objective).toBe("OUTCOME_LEADS");
  });

  it("composes two fan-out edits without clobbering (objective + region)", () => {
    const { updates } = buildPlanEditPayload({
      changes: [
        { field: "objective", new_value: "OUTCOME_LEADS" },
        { field: "region", new_value: "GB" },
      ],
      planData: samplePlan(),
    });
    // objective survived the region fan-out, and geo applied to the same tree
    expect(updates.campaigns[0].objective).toBe("OUTCOME_LEADS");
    expect(updates.campaigns[0].ad_sets[0].targeting.geo_locations.countries).toEqual(["GB"]);
  });
});
