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

  // Upper-funnel objectives have no sale, so the ledger must never carry a
  // purchase CPA — future Blot would grade reach against a sale bar. The bar is
  // cost-per-result, which may be null until a test grounds it (honest baseline).
  describe("upper-funnel objectives — no phantom CPA reaches the ledger", () => {
    const awareness = (econ = {}) => ({
      objective: "OUTCOME_AWARENESS",
      daily_budget_cents: 5000,
      economics: { expected_cost_per_result_cents: 800, projected_weekly_results: 43750, ...econ },
      campaigns: [{ ad_sets: [{ role: "cold", targeting: { countries: ["US"] } }] }],
    });

    it("nulls the whole CPA trio regardless of what the plan carries", () => {
      // Even if a stray CPA leaked onto plan_data, the summary must not surface it.
      const s = buildPlanSummary({ ...awareness(), break_even_cpa_cents: 3190, target_cpa_cents: 2500, expected_cpa_cents: 2200 });
      expect(s.break_even_cpa_cents).toBeNull();
      expect(s.target_cpa_cents).toBeNull();
      expect(s.expected_cpa_cents).toBeNull();
      expect(s.expected_cpa_confidence).toBeNull();
      expect(s.expected_cpa_source).toBeNull();
    });

    it("carries the cost-per-result bar + projected volume when grounded", () => {
      const s = buildPlanSummary(awareness());
      expect(s.expected_cost_per_result_cents).toBe(800);
      expect(s.projected_weekly_results).toBe(43750);
    });

    it("leaves the bar null when no test has grounded a cost yet (honest baseline)", () => {
      const s = buildPlanSummary(awareness({ expected_cost_per_result_cents: null, projected_weekly_results: null }));
      expect(s.expected_cost_per_result_cents).toBeNull();
      expect(s.projected_weekly_results).toBeNull();
      expect(s.target_cpa_cents).toBeNull();
    });
  });

  describe("the offer (the deal) as a revisitable lever", () => {
    it("is null when the campaign ran at full price", () => {
      const s = buildPlanSummary(syntheticRawPlan());
      expect(s.offer).toBeNull();
    });

    it("carries the deal + what it costs so the read can weigh it", () => {
      const pd = { ...syntheticRawPlan(), offer: {
        type: "discount_percent",
        description: "20% off your first order",
        new_customer_only: true,
        economics: { applied: true, base_margin_pct: 55, margin_pct: 35, aov_delta_pct: null },
      } };
      const s = buildPlanSummary(pd);
      expect(s.offer).toEqual({
        type: "discount_percent",
        description: "20% off your first order",
        new_customer_only: true,
        base_margin_pct: 55,
        effective_margin_pct: 35,
        aov_delta_pct: null,
      });
    });

    it("omits economics when the offer had no margin/AOV impact (messaging-only)", () => {
      const pd = { ...syntheticRawPlan(), offer: {
        type: "lead_magnet", description: "Free sizing guide", economics: null,
      } };
      const s = buildPlanSummary(pd);
      expect(s.offer.description).toBe("Free sizing guide");
      expect(s.offer.base_margin_pct).toBeNull();
      expect(s.offer.effective_margin_pct).toBeNull();
    });
  });
});
