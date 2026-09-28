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

  it("budget_control maps CBO/ABO to budget_level (campaign/adset) across campaigns", () => {
    const abo = buildPlanEditPayload({
      changes: [{ field: "budget_control", new_value: "ABO" }],
      planData: samplePlan(),
    });
    expect(abo.updates.budget_level).toBe("adset");
    expect(abo.updates.campaigns[0].budget_level).toBe("adset");
    const cbo = buildPlanEditPayload({
      changes: [{ field: "budget_control", new_value: "CBO" }],
      planData: { ...samplePlan(), budget_level: "adset" },
    });
    expect(cbo.updates.budget_level).toBe("campaign");
  });

  it("stacks a budget + budget_control change in one card (the CBO-correction bundle)", () => {
    const { updates } = buildPlanEditPayload({
      changes: [
        { field: "budget_cents", new_value: 22300 },
        { field: "budget_control", new_value: "CBO" },
      ],
      planData: { ...samplePlan(), budget_level: "adset" },
    });
    expect(updates.budget_cents).toBe(22300);
    expect(updates.budget_level).toBe("campaign");
  });

  // Real v5 plans are campaigns-only (route.js deletes the flat ad_sets mirror).
  const canonicalPlan = () => ({
    objective: "OUTCOME_SALES",
    campaigns: [{ ad_sets: [{ name: "Cold", optimization_event: "PURCHASE", targeting: {} }] }],
  });

  it("routes a per-ad-set edit by ad_set_index to its transform", () => {
    const { updates, regenerate } = buildPlanEditPayload({
      changes: [{ field: "adset_optimization_event", ad_set_index: 0, new_value: "ADD_TO_CART" }],
      planData: canonicalPlan(),
    });
    expect(updates.campaigns[0].ad_sets[0].optimization_event).toBe("ADD_TO_CART");
    // Per-ad-set edits never trigger a structure rebuild.
    expect(regenerate).not.toContain("structure");
  });

  it("routes a per-ad-set budget edit (ABO) by index", () => {
    const { updates } = buildPlanEditPayload({
      changes: [{ field: "adset_budget", ad_set_index: 0, new_value: 5000 }],
      planData: canonicalPlan(),
    });
    expect(updates.campaigns[0].ad_sets[0].budget_cents).toBe(5000);
  });

  it("margin_percent mirrors across the economics persistence paths", () => {
    const { updates } = buildPlanEditPayload({
      changes: [{ field: "margin_percent", new_value: 45 }],
      planData: samplePlan(),
    });
    expect(updates.margin_percent).toBe(45);
    expect(updates.economics.margin_percent).toBe(45);
  });

  it("lead_conversion_location fans the LEADS destination across ad-sets", () => {
    const { updates } = buildPlanEditPayload({
      changes: [{ field: "lead_conversion_location", new_value: "WEBSITE" }],
      planData: samplePlan(),
    });
    expect(updates.lead_conversion_location).toBe("WEBSITE");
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
    // The plan-level field stays Blot form ("LEADS"); the campaign copy is Meta
    // form ("OUTCOME_LEADS"), which is what push sends and the brief renders.
    expect(updates.objective).toBe("LEADS");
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

  it("add_ad_set appends a new ad set (even split) and NEVER requests structure regen", () => {
    const { updates, regenerate } = buildPlanEditPayload({
      changes: [{ field: "add_ad_set", new_value: { role: "prospecting", audience_note: "New interest test" } }],
      planData: samplePlan(),
    });
    // getAdSets prefers the flat ad_sets tree, so the partial targets it.
    expect(updates.ad_sets).toHaveLength(2);
    expect(updates.ad_sets.map((a) => a.budget_split_pct)).toEqual([50, 50]);
    expect(updates.ad_sets[1].targeting_rationale).toBe("New interest test");
    expect(regenerate).toContain("budget");
    // The PATCH "structure" regen rebuilds ad_sets from scratch and would wipe
    // the appended set — must NOT be requested for an add_ad_set.
    expect(regenerate).not.toContain("structure");
  });

  it("bundling a budget bump can't smuggle structure regen back in (clobber guard)", () => {
    const { updates, regenerate } = buildPlanEditPayload({
      changes: [
        { field: "budget_cents", new_value: 12000 },
        { field: "add_ad_set", new_value: { role: "prospecting" } },
      ],
      planData: samplePlan(),
    });
    // Both land in one payload: the raised campaign budget AND the second set.
    expect(updates.budget_cents).toBe(12000);
    expect(updates.ad_sets).toHaveLength(2);
    // budget_cents alone would request "structure"; with an add_ad_set present it
    // is stripped so the appended set survives the PATCH regen.
    expect(regenerate).not.toContain("structure");
  });

  it("add_ad_set seeds Blot-resolved interests onto the new set + drops Advantage+", () => {
    const { updates } = buildPlanEditPayload({
      changes: [{
        field: "add_ad_set",
        new_value: {
          role: "prospecting",
          interests: [{ id: "6003", name: "Dog owners" }, { id: "6004", name: "Petco" }],
        },
      }],
      planData: samplePlan(),
    });
    const added = updates.ad_sets[1];
    expect(added.targeting.interests).toEqual([{ id: "6003", name: "Dog owners" }, { id: "6004", name: "Petco" }]);
    expect(added.targeting.advantage_audience).toBe(false);
  });
});

/**
 * ⚠️ A BUDGET CHANGE MOVES THE DAILY FIGURE. Live 2026-09-28: $50 → $500/day was approved
 * in chat, only budget_cents was written, and the regen kept the old daily_budget_cents,
 * so the display said $500/day while the draft and the math ran on $50.
 */
describe("buildPlanEditPayload — the budget", () => {
  const change = (v) => [{ field: "budget_cents", new_value: v }];

  it("writes the daily figure on a daily plan", () => {
    const { updates } = buildPlanEditPayload({ changes: change(50000), planData: { budget_period: "daily", budget_cents: 5000, daily_budget_cents: 5000, schedule: { duration_days: 30 } } });
    expect(updates).toMatchObject({ budget_cents: 50000, daily_budget_cents: 50000 });
  });

  it("keeps the run total where the plan holds one", () => {
    const { updates } = buildPlanEditPayload({ changes: change(50000), planData: { budget_period: "daily", budget_cents: 150000, daily_budget_cents: 5000, schedule: { duration_days: 30 } } });
    expect(updates).toMatchObject({ budget_cents: 1500000, daily_budget_cents: 50000 });
  });

  it("spreads a lifetime budget over the run", () => {
    const { updates } = buildPlanEditPayload({ changes: change(300000), planData: { budget_period: "lifetime", budget_cents: 150000, schedule: { duration_days: 30 } } });
    expect(updates).toMatchObject({ budget_cents: 300000, lifetime_budget_cents: 300000, daily_budget_cents: 10000 });
  });
});
