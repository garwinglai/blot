import { describe, it, expect } from "vitest";
import { buildUpperFunnelPlan } from "../buildUpperFunnelPlan";

const BASE = {
  brand_name: "Apex Trail Report",
  product_focus: { name: "Trail Conditions", landing_page_url: "https://apex.example/conditions" },
  geo: { country: "US", states: [] },
  budget: { period: "daily", daily_budget_cents: 4000 },
  schedule: { start_date: null, end_date: null, duration_days: 30 },
  pixel_id: null,
  page_id: "pg_1",
  customer_list_audiences: null,
};

describe("buildUpperFunnelPlan", () => {
  it("never has conversion economics (no break-even / CPA / margin) for any upper-funnel objective", () => {
    for (const obj of ["OUTCOME_TRAFFIC", "OUTCOME_ENGAGEMENT", "OUTCOME_AWARENESS"]) {
      const plan = buildUpperFunnelPlan(obj, BASE);
      expect(plan.campaign.objective).toBe(obj);
      expect(plan.economics.target_cpa_cents).toBeNull();
      expect(plan.economics.aov_cents).toBeNull();
      expect(plan.economics.margin_percent).toBeNull();
      expect(plan.ad_sets).toHaveLength(1);
      expect(plan.ad_sets[0].budget_split_pct).toBe(100);
    }
  });

  it("Traffic honors the strategist's event and clamps LPV→LINK_CLICK without a pixel", () => {
    const lpvNoPixel = buildUpperFunnelPlan("OUTCOME_TRAFFIC", { ...BASE, optimization_event: "LANDING_PAGE_VIEWS" });
    expect(lpvNoPixel.ad_sets[0].optimization_event).toBe("LINK_CLICK");
    const lpvWithPixel = buildUpperFunnelPlan("OUTCOME_TRAFFIC", { ...BASE, pixel_id: "px_1", optimization_event: "LANDING_PAGE_VIEWS" });
    expect(lpvWithPixel.ad_sets[0].optimization_goal).toBe("LANDING_PAGE_VIEWS");
    expect(lpvWithPixel.campaign.promoted_object.pixel_id).toBe("px_1");
  });

  it("Engagement promotes the Page and maps POST_ENGAGEMENT → POST_ENGAGEMENT goal", () => {
    const plan = buildUpperFunnelPlan("OUTCOME_ENGAGEMENT", { ...BASE, optimization_event: "POST_ENGAGEMENT" });
    expect(plan.ad_sets[0].optimization_goal).toBe("POST_ENGAGEMENT");
    expect(plan.campaign.promoted_object.page_id).toBe("pg_1");
    expect(plan.campaign.promoted_object.pixel_id).toBeNull();
  });

  it("Awareness defaults to REACH and promotes neither a pixel nor a page", () => {
    const plan = buildUpperFunnelPlan("OUTCOME_AWARENESS", { ...BASE });
    expect(plan.ad_sets[0].optimization_event).toBe("REACH");
    expect(plan.ad_sets[0].optimization_goal).toBe("REACH");
    expect(plan.campaign.promoted_object.pixel_id).toBeNull();
    expect(plan.campaign.promoted_object.page_id).toBeNull();
  });

  it("THRUPLAY is legal for both Engagement and Awareness", () => {
    expect(buildUpperFunnelPlan("OUTCOME_ENGAGEMENT", { ...BASE, optimization_event: "THRUPLAY" }).ad_sets[0].optimization_goal).toBe("THRUPLAY");
    expect(buildUpperFunnelPlan("OUTCOME_AWARENESS", { ...BASE, optimization_event: "THRUPLAY" }).ad_sets[0].optimization_goal).toBe("THRUPLAY");
  });

  it("projects weekly results only when a grounded per-result cost is supplied", () => {
    const without = buildUpperFunnelPlan("OUTCOME_TRAFFIC", { ...BASE, optimization_event: "LINK_CLICK" });
    expect(without.economics.projected_weekly_results).toBeNull();
    const withCost = buildUpperFunnelPlan("OUTCOME_TRAFFIC", { ...BASE, optimization_event: "LINK_CLICK", expected_cost_per_result_cents: 40 });
    // $40/day × 7 / $0.40 = 700
    expect(withCost.economics.projected_weekly_results).toBe(700);
  });

  it("throws on a non-upper-funnel objective (defensive)", () => {
    expect(() => buildUpperFunnelPlan("OUTCOME_SALES", BASE)).toThrow(/unsupported objective/i);
  });
});
