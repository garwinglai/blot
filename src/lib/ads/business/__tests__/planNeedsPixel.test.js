import { describe, it, expect } from "vitest";
import { planNeedsPixel } from "../planNeedsPixel";

describe("planNeedsPixel — objective-driven, shape-agnostic (§14 collapse)", () => {
  it("requires a pixel for Sales (both objective spellings)", () => {
    expect(planNeedsPixel({ objective: "SALES" }).required).toBe(true);
    expect(planNeedsPixel({ objective: "OUTCOME_SALES" }).required).toBe(true);
  });

  it("requires a pixel for Leads, mirroring push (which throws without one)", () => {
    expect(planNeedsPixel({ objective: "LEADS" }).required).toBe(true);
    expect(planNeedsPixel({ objective: "OUTCOME_LEADS" }).required).toBe(true);
  });

  it("does not require a pixel for Traffic / Awareness / Engagement", () => {
    expect(planNeedsPixel({ objective: "TRAFFIC" }).required).toBe(false);
    expect(planNeedsPixel({ objective: "AWARENESS" }).required).toBe(false);
    expect(planNeedsPixel({ objective: "ENGAGEMENT" }).required).toBe(false);
  });

  it("is shape-agnostic: a Leads plan requires a pixel whether ad_sets carry optimization_goal or not", () => {
    // buildSalesPlan shape — flat ad_sets carry optimization_goal
    const buildSalesPlanShape = {
      objective: "LEADS",
      ad_sets: [{ role: "prospecting", optimization_goal: "OFFSITE_CONVERSIONS" }],
    };
    // canonical campaigns[] shape — ad_sets carry optimization_event, NO optimization_goal.
    // This is the case the old per-ad-set scan silently under-reported.
    const campaignsShape = {
      objective: "LEADS",
      campaigns: [{ ad_sets: [{ audience_role: "cold", optimization_event: "LEAD" }] }],
    };
    expect(planNeedsPixel(buildSalesPlanShape).required).toBe(true);
    expect(planNeedsPixel(campaignsShape).required).toBe(true);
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
