import { describe, it, expect } from "vitest";
import { llmPlanToPlanData } from "../llmPlanToPlanData";
import { buildAdSetLabel } from "../naming";

// Lolliday Studio, 2026-08-13. A florist at 675 Ponce De Leon Ave NE targeting
// 15 miles. The plan brief read "Within 15 mi of your business". The ad set that
// transform.js pushes to Meta was named "Prospecting — US", because the name was
// quoted from the model while the targeting came from savedGeo.
const LOCAL_GEO_INTENT = {
  type: "custom_locations",
  custom_locations: [{ radius: 15, latitude: 33.7726, longitude: -84.3654, distance_unit: "mile" }],
  local_address: { line1: "675 Ponce De Leon Ave NE", city: "Atlanta", region: "GA", country: "US" },
};

function llmPlan(adSetName) {
  return {
    campaigns: [{
      objective: "OUTCOME_LEADS",
      budget_cents: 10000,
      budget_period: "daily",
      ad_sets: [{
        name: adSetName,
        audience_role: "cold",
        targeting: { age: { min: 18, max: 65 } },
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

describe("buildAdSetLabel", () => {
  it("names the role and the real geo", () => {
    expect(buildAdSetLabel("cold", { countries: ["US"] })).toBe("Prospecting — US");
    expect(buildAdSetLabel("retention", { countries: ["US"] })).toBe("Retargeting — US");
    expect(buildAdSetLabel("lookalike", { countries: ["US"] })).toBe("Lookalike — US");
  });

  it("defaults to US only when the geo says nothing", () => {
    expect(buildAdSetLabel("cold", null)).toBe("Prospecting — US");
  });
});

describe("llmPlanToPlanData — ad set name follows the targeting, not the model", () => {
  it("does not let the model call a 15-mile Atlanta radius 'US'", () => {
    const plan = llmPlanToPlanData(llmPlan("Prospecting — US"), {
      workingDraft: { user_inputs: { geo_intent: LOCAL_GEO_INTENT } },
    });
    const adSet = firstAdSet(plan);
    expect(adSet.name).toBe("Prospecting — Atlanta 15mi");
    // The targeting was already right. The name is what was lying.
    expect(adSet.targeting.custom_locations[0].radius).toBe(15);
    expect(adSet.targeting.countries).toEqual([]);
  });

  it("ignores an invented geo in either direction", () => {
    const plan = llmPlanToPlanData(llmPlan("Prospecting — Nationwide Blitz"), {
      workingDraft: { user_inputs: { geo_intent: LOCAL_GEO_INTENT } },
    });
    expect(firstAdSet(plan).name).toBe("Prospecting — Atlanta 15mi");
  });

  it("leaves a genuinely national campaign named the way it always was", () => {
    const plan = llmPlanToPlanData(llmPlan("Prospecting — US"), {
      workingDraft: { user_inputs: { geo_intent: { type: "nationwide", countries: ["US"] } } },
    });
    expect(firstAdSet(plan).name).toBe("Prospecting — US");
  });

  it("names the states when the plan targets states", () => {
    const plan = llmPlanToPlanData(llmPlan("Prospecting — US"), {
      workingDraft: {
        user_inputs: {
          geo_intent: { type: "states", regions: [{ key: "US:GA", name: "Georgia" }] },
        },
      },
    });
    expect(firstAdSet(plan).name).toBe("Prospecting — Georgia");
  });
});
