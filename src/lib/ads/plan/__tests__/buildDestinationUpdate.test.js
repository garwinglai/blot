import { describe, it, expect } from "vitest";
import { buildDestinationUpdate } from "../planEditTransforms";

// A leads plan carrying the strategist-v5 nested shape (campaigns[].ad_sets) plus
// a pinned pixel — the switch must fan across every ad set.
const PLAN = {
  pixel_id: "px_1",
  lead_conversion_location: "INSTANT_FORM",
  campaigns: [
    {
      ad_sets: [
        { id: "as1", optimization_goal: "LEAD_GENERATION", optimization_event: "LEAD",
          promoted_object: { page_id: "pg_1", pixel_id: null, custom_event_type: null } },
        { id: "as2", optimization_goal: "LEAD_GENERATION", optimization_event: "LEAD",
          promoted_object: { page_id: "pg_1" } },
      ],
    },
  ],
};

describe("buildDestinationUpdate", () => {
  it("switches to WEBSITE: OFFSITE_CONVERSIONS + pixel promoted_object across all ad sets", () => {
    const u = buildDestinationUpdate(PLAN, "WEBSITE");
    expect(u.lead_conversion_location).toBe("WEBSITE");
    for (const as of u.campaigns[0].ad_sets) {
      expect(as.optimization_goal).toBe("OFFSITE_CONVERSIONS");
      expect(as.destination_type).toBe("WEBSITE");
      expect(as.promoted_object).toMatchObject({ pixel_id: "px_1", custom_event_type: "LEAD", page_id: null });
    }
  });

  it("switches to INSTANT_FORM: LEAD_GENERATION + page promoted_object, preserving page_id + destination ON_AD", () => {
    const website = buildDestinationUpdate(PLAN, "WEBSITE");
    const back = buildDestinationUpdate({ ...PLAN, ...website }, "INSTANT_FORM");
    expect(back.lead_conversion_location).toBe("INSTANT_FORM");
    const as = back.campaigns[0].ad_sets[0];
    expect(as.optimization_goal).toBe("LEAD_GENERATION");
    expect(as.destination_type).toBe("ON_AD");
    expect(as.promoted_object.pixel_id).toBeNull();
    expect(as.promoted_object.custom_event_type).toBeNull();
  });

  it("defaults an unknown location to INSTANT_FORM (never produces an invalid ad set)", () => {
    const u = buildDestinationUpdate(PLAN, "GIBBERISH");
    expect(u.lead_conversion_location).toBe("INSTANT_FORM");
    expect(u.campaigns[0].ad_sets[0].optimization_goal).toBe("LEAD_GENERATION");
  });

  it("leaves pixel null on WEBSITE when the plan has no pinned pixel (gated at review, not here)", () => {
    const u = buildDestinationUpdate({ ...PLAN, pixel_id: null }, "WEBSITE");
    expect(u.campaigns[0].ad_sets[0].promoted_object.pixel_id).toBeNull();
  });
});
