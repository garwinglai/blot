import { describe, it, expect } from "vitest";
import { planNeedsPixel } from "../planNeedsPixel";

describe("planNeedsPixel — objective-driven, shape-agnostic (§14 collapse)", () => {
  it("requires a pixel for Sales (both objective spellings)", () => {
    expect(planNeedsPixel({ objective: "SALES" }).required).toBe(true);
    expect(planNeedsPixel({ objective: "OUTCOME_SALES" }).required).toBe(true);
  });

  it("requires a pixel for Website leads but NOT Instant Form leads", () => {
    expect(planNeedsPixel({ objective: "LEADS", lead_conversion_location: "WEBSITE" }).required).toBe(true);
    expect(planNeedsPixel({ objective: "OUTCOME_LEADS", lead_conversion_location: "INSTANT_FORM" }).required).toBe(false);
    // Bare leads defaults to Instant Form (the no-site path) → no pixel needed.
    expect(planNeedsPixel({ objective: "LEADS" }).required).toBe(false);
  });

  it("does not require a pixel for Traffic / Awareness / Engagement", () => {
    expect(planNeedsPixel({ objective: "TRAFFIC" }).required).toBe(false);
    expect(planNeedsPixel({ objective: "AWARENESS" }).required).toBe(false);
    expect(planNeedsPixel({ objective: "ENGAGEMENT" }).required).toBe(false);
  });

  it("infers the lead destination from either ad-set shape", () => {
    // buildSalesPlan shape — flat ad_sets carry optimization_goal. OFFSITE_
    // CONVERSIONS → Website → pixel required.
    const websiteViaGoal = {
      objective: "LEADS",
      ad_sets: [{ role: "prospecting", optimization_goal: "OFFSITE_CONVERSIONS" }],
    };
    // LEAD_GENERATION on the ad set → Instant Form → no pixel.
    const instantViaGoal = {
      objective: "LEADS",
      campaigns: [{ ad_sets: [{ audience_role: "cold", optimization_goal: "LEAD_GENERATION" }] }],
    };
    expect(planNeedsPixel(websiteViaGoal).required).toBe(true);
    expect(planNeedsPixel(instantViaGoal).required).toBe(false);
  });

  it("requires a pixel for a MIXED leads plan (one form ad set + one website ad set)", () => {
    const mixed = {
      objective: "OUTCOME_LEADS",
      lead_conversion_location: "INSTANT_FORM", // plan default is form…
      ad_sets: [
        { conversion_location: "INSTANT_FORM" },
        { conversion_location: "WEBSITE" }, // …but one ad set is website → pixel needed
      ],
    };
    expect(planNeedsPixel(mixed).required).toBe(true);
  });

  it("needs no pixel when every ad set is an Instant Form", () => {
    const allForm = {
      objective: "OUTCOME_LEADS",
      ad_sets: [{ conversion_location: "INSTANT_FORM" }, { conversion_location: "INSTANT_FORM" }],
    };
    expect(planNeedsPixel(allForm).required).toBe(false);
  });

  it("treats promoted_object.pixel_id as a positive signal regardless of objective", () => {
    const pd = { objective: "TRAFFIC", campaign: { promoted_object: { pixel_id: "123" } } };
    expect(planNeedsPixel(pd).required).toBe(true);
  });

  it("reads objective from planData.campaign.objective when top-level absent", () => {
    expect(planNeedsPixel({ campaign: { objective: "SALES" } }).required).toBe(true);
  });

  it("returns a normalized Meta objective and a plain-language reason", () => {
    const sales = planNeedsPixel({ objective: "SALES" });
    expect(sales.objective).toBe("OUTCOME_SALES");
    expect(sales.reason).toMatch(/pixel/i);
    const traffic = planNeedsPixel({ objective: "TRAFFIC" });
    expect(traffic.reason).toMatch(/no pixel is required/i);
  });

  it("never throws on null / empty plan_data", () => {
    expect(() => planNeedsPixel(null)).not.toThrow();
    expect(() => planNeedsPixel({})).not.toThrow();
  });
});
