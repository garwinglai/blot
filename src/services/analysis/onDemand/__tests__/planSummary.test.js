import { describe, it, expect } from "vitest";
import { buildPlanSummary } from "../planSummary";
import { syntheticRawPlan } from "../__fixtures__/syntheticCampaign";

describe("buildPlanSummary", () => {
  it("returns null when there is no plan (imported campaign)", () => {
    expect(buildPlanSummary(null)).toBeNull();
    expect(buildPlanSummary(undefined)).toBeNull();
    expect(buildPlanSummary({})).toBeNull(); // no objective = not a real plan
  });

  it("pulls the bar and the projection with its confidence + provenance (v5 shape)", () => {
    const s = buildPlanSummary(syntheticRawPlan());
    expect(s.break_even_cpa_cents).toBe(3190); // truth — the profit line
    expect(s.target_cpa_cents).toBe(2500);
    expect(s.expected_cpa_cents).toBe(2200);
    expect(s.expected_cpa_confidence).toBe("low"); // the read must weight the projection by this
    expect(s.expected_cpa_source).toBe("funnel_estimator_sourced"); // provenance to weight by
  });

  it("builds a plain budget display and carries the thesis", () => {
    const s = buildPlanSummary(syntheticRawPlan());
    expect(s.budget).toBe("$110/day");
    expect(s.objective).toBe("OUTCOME_SALES");
    expect(s.geo).toBe("United States");
    expect(s.angle).toBe("Real results in 14 days"); // pulled from the ad set's creative brief
    expect(s.product).toEqual({
      name: "Glow Serum",
      price_cents: 5900,
      margin_percent: 55,
      landing_url: "https://glow.example/products/serum",
    });
  });

  it("compacts the planned audience to role + age + geo (v5 campaigns[].ad_sets)", () => {
    const s = buildPlanSummary(syntheticRawPlan());
    expect(s.audience).toEqual([{ role: "cold", age: "18-65", geo: ["US"] }]);
  });

  it("carries the risks Blot flagged at launch, for the read to check against reality", () => {
    const s = buildPlanSummary(syntheticRawPlan());
    expect(s.flagged_risks).toHaveLength(2);
    expect(s.flagged_risks[0]).toMatchObject({ severity: "warn" });
    expect(s.flagged_risks[0].title).toContain("low-confidence estimate");
    expect(s.flagged_risks.map((r) => r.severity).every((v) => typeof v === "string")).toBe(true);
  });

  it("reads the legacy v4 shape too (CPA under economics, top-level ad_sets)", () => {
    const v4 = {
      objective: "OUTCOME_SALES",
      economics: { target_cpa_cents: 1733, expected_cpa_cents: 1900, min_daily_budget_cents: 50000 },
      product_focus: { name: "Blackthorn Candle", price_cents: 4500, margin_percent: 55, landing_page_url: "https://acme.com/x" },
      ad_sets: [
        { name: "Prospecting", audience_type: "cold", targeting: { geo_locations: { countries: ["US"] }, age_range: { min: 18, max: 65 } } },
      ],
    };
    const s = buildPlanSummary(v4);
    expect(s.target_cpa_cents).toBe(1733);
    expect(s.expected_cpa_cents).toBe(1900);
    expect(s.budget).toBe("$500/day");
    expect(s.product.name).toBe("Blackthorn Candle");
    expect(s.product.landing_url).toBe("https://acme.com/x");
    expect(s.audience).toEqual([{ role: "cold", age: "18-65", geo: ["US"] }]);
  });

  it("degrades to nulls when strategic fields are absent (a bare plan)", () => {
    const s = buildPlanSummary({ objective: "OUTCOME_SALES" });
    expect(s).not.toBeNull();
    expect(s.break_even_cpa_cents).toBeNull();
    expect(s.expected_cpa_cents).toBeNull();
    expect(s.audience).toBeNull();
    expect(s.flagged_risks).toBeNull();
    expect(s.angle).toBeNull();
  });
});
