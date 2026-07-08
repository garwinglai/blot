/**
 * getPlanPixelId / pinPlanPixel — the plan-pinned pixel contract.
 * Covers both persisted plan shapes (buildSalesPlan campaign.promoted_object
 * and v5 plan-level pixel_id / campaigns[]).
 */
import { describe, it, expect } from "vitest";
import { getPlanPixelId, pinPlanPixel } from "../planAccessors";

describe("getPlanPixelId", () => {
  it("reads campaign.promoted_object (buildSalesPlan shape)", () => {
    const plan = { campaign: { promoted_object: { pixel_id: "px1" } } };
    expect(getPlanPixelId(plan)).toBe("px1");
  });

  it("reads plan-level pixel_id (v5 shape)", () => {
    expect(getPlanPixelId({ pixel_id: "px2" })).toBe("px2");
  });

  it("reads campaigns[0].promoted_object as a fallback", () => {
    const plan = { campaigns: [{ promoted_object: { pixel_id: "px3" } }] };
    expect(getPlanPixelId(plan)).toBe("px3");
  });

  it("prefers the campaign pin over the plan-level field", () => {
    const plan = {
      pixel_id: "px_plan",
      campaign: { promoted_object: { pixel_id: "px_campaign" } },
    };
    expect(getPlanPixelId(plan)).toBe("px_campaign");
  });

  it("returns null when nothing is pinned", () => {
    expect(getPlanPixelId({})).toBeNull();
    expect(getPlanPixelId(null)).toBeNull();
    expect(getPlanPixelId({ campaign: { promoted_object: { pixel_id: null } } })).toBeNull();
  });
});

describe("pinPlanPixel", () => {
  it("stamps the plan-level pixel_id without mutating the original", () => {
    const plan = { objective: "OUTCOME_SALES" };
    const next = pinPlanPixel(plan, "px9");
    expect(next.pixel_id).toBe("px9");
    expect(plan.pixel_id).toBeUndefined();
  });

  it("keeps campaign.promoted_object in sync when present", () => {
    const plan = {
      campaign: { promoted_object: { pixel_id: "px_old", custom_event_type: "PURCHASE" } },
    };
    const next = pinPlanPixel(plan, "px_new");
    expect(next.pixel_id).toBe("px_new");
    expect(next.campaign.promoted_object.pixel_id).toBe("px_new");
    expect(next.campaign.promoted_object.custom_event_type).toBe("PURCHASE");
    expect(plan.campaign.promoted_object.pixel_id).toBe("px_old");
  });

  it("round-trips with getPlanPixelId on both shapes", () => {
    expect(getPlanPixelId(pinPlanPixel({}, "pxA"))).toBe("pxA");
    expect(
      getPlanPixelId(pinPlanPixel({ campaign: { promoted_object: { pixel_id: null } } }, "pxB")),
    ).toBe("pxB");
  });
});
