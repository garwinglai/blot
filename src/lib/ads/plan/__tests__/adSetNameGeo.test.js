import { describe, it, expect } from "vitest";
import { llmPlanToPlanData } from "../llmPlanToPlanData";

// A local business targeting a 15-mile radius — the ad set name must follow
// the real targeting (savedGeo), not a name the model quoted.
const LOCAL_GEO_INTENT = {
  type: "custom_locations",
  custom_locations: [{ radius: 15, latitude: 33.7726, longitude: -84.3654, distance_unit: "mile" }],
  local_address: { line1: "675 Ponce De Leon Ave NE", city: "Atlanta", region: "GA", country: "US" },
};

function llmPlan(adSetName, targeting = { age: { min: 18, max: 65 } }) {
  return {
    campaigns: [{
      objective: "OUTCOME_LEADS",
      budget_cents: 10000,
      budget_period: "daily",
      ad_sets: [{
        name: adSetName,
        audience_role: "cold",
        targeting,
        optimization_event: "LEAD",
        budget_cents: 10000,
        budget_split_pct: 100,
      }],
    }],
  };
}

function firstAdSet(plan) {
  return plan.campaigns[0].ad_sets[0];
}

describe("llmPlanToPlanData — ad set name follows the targeting, not the model", () => {
  it("does not let the model call a 15-mile Atlanta radius 'US'", () => {
    const plan = llmPlanToPlanData(llmPlan("Prospecting — US"), {
      workingDraft: { user_inputs: { geo_intent: LOCAL_GEO_INTENT } },
    });
    const adSet = firstAdSet(plan);
    expect(adSet.name).toBe("Lead | Broad | 15mi");
    // The targeting was already right. The name is what was lying.
    expect(adSet.targeting.custom_locations[0].radius).toBe(15);
    expect(adSet.targeting.countries).toEqual([]);
  });

  it("ignores an invented geo in either direction", () => {
    const plan = llmPlanToPlanData(llmPlan("Prospecting — Nationwide Blitz"), {
      workingDraft: { user_inputs: { geo_intent: LOCAL_GEO_INTENT } },
    });
    expect(firstAdSet(plan).name).toBe("Lead | Broad | 15mi");
  });

  it("names a national campaign by its country", () => {
    const plan = llmPlanToPlanData(llmPlan("Prospecting — US"), {
      workingDraft: { user_inputs: { geo_intent: { type: "nationwide", countries: ["US"] } } },
    });
    expect(firstAdSet(plan).name).toBe("Lead | Broad | US");
  });

  it("names the states by code when the plan targets states", () => {
    const plan = llmPlanToPlanData(llmPlan("Prospecting — US"), {
      workingDraft: {
        user_inputs: {
          geo_intent: { type: "states", regions: [{ key: "US:GA", name: "Georgia" }] },
        },
      },
    });
    expect(firstAdSet(plan).name).toBe("Lead | Broad | GA");
  });

  const NATIONAL = { workingDraft: { user_inputs: { geo_intent: { type: "nationwide", countries: ["US"] } } } };

  it("names Advantage+ audience as Adv+", () => {
    const plan = llmPlanToPlanData(llmPlan("anything", { advantage_audience: true }), NATIONAL);
    expect(firstAdSet(plan).name).toBe("Lead | Adv+ | US");
  });

  // The audience call lands after the translate and turns Advantage+ off, so a name
  // taken before it would still say Adv+ on an ad set bound to its interests.
  it("names the ad set after Blot's interest call, not before it", () => {
    const plan = llmPlanToPlanData(llmPlan("anything", { advantage_audience: true }), {
      workingDraft: {
        user_inputs: {
          geo_intent: { type: "nationwide", countries: ["US"] },
          seed_interests: [{ id: "6003", name: "Dogs" }],
        },
      },
    });
    expect(firstAdSet(plan).name).toBe("Lead | Interest: Dogs | US");
  });
});
