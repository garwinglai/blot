import { describe, it, expect } from "vitest";
import { structureToProposedPlan } from "../structureToProposedPlan";
import { buildSalesPlan } from "@/lib/ads/plan/buildSalesPlan";
import { llmPlanToPlanData } from "@/lib/ads/plan/llmPlanToPlanData";

// Mirrors the golden buildSalesPlan fixture (2 ad sets: prospecting + retention,
// with a past-customers exclusion on prospecting and direct-target on retention).
const BASE = {
  brand_name: "Acme Candles",
  product_focus: { product_id: "gid://shopify/Product/789", name: "Blackthorn Candle", price_cents: 4500, margin_percent: 55 },
  geo: { type: "nationwide", countries: ["US"] },
  budget: { period: "daily", daily_budget_cents: 50000 },
  schedule: { start_date: "2026-04-25", end_date: "2026-05-09", duration_days: 14 },
  pixel_id: "123456789",
  customer_list_audiences: {
    past_customers_audience_id: "6000001",
    value_based_audience_id: "6000002",
    lookalike_audience_id: "6000003",
    lookalike_source: "value_based",
    lookalike_countries: ["US"],
    list_name: "Acme Customers",
  },
  cohort: { size: 1450, repeat_rate: 0.34, avg_ltv_cents: 8200, match_count: null },
};

describe("structureToProposedPlan — buildSalesPlan structure → PlanOutputSchema proposed_plan (§13)", () => {
  it("returns null for malformed structure", () => {
    expect(structureToProposedPlan(null)).toBeNull();
    expect(structureToProposedPlan({})).toBeNull();
    expect(structureToProposedPlan({ campaign: {} })).toBeNull();
  });

  it("produces a single combined campaign carrying the builder objective + budget", () => {
    const structure = buildSalesPlan(BASE);
    const plan = structureToProposedPlan(structure, { objective: "OUTCOME_SALES" });
    expect(plan.campaigns).toHaveLength(1);
    const c = plan.campaigns[0];
    expect(c.objective).toBe("OUTCOME_SALES");
    expect(c.budget_period).toBe("daily");
    expect(c.budget_cents).toBe(50000);
    expect(c.budget_level).toBe("campaign");
  });

  it("maps each ad set to canonical fields (audience_role, geo.countries, creative_brief.ad_count)", () => {
    const structure = buildSalesPlan(BASE);
    const plan = structureToProposedPlan(structure, { objective: "OUTCOME_SALES" });
    const adSets = plan.campaigns[0].ad_sets;
    expect(adSets.length).toBe(structure.ad_sets.length);
    const prospecting = adSets[0];
    expect(prospecting.audience_role).toBe("cold"); // role "prospecting" → cold
    expect(prospecting.targeting.geo.countries).toEqual(["US"]);
    expect(prospecting.optimization_event).toBe(structure.ad_sets[0].optimization_event);
    expect(prospecting.creative_brief.ad_count).toBe(structure.ad_sets[0].ads_per_ad_set);
    expect(prospecting.creative_brief.primary_cta).toBe("SHOP_NOW");
  });

  it("MONEY-CRITICAL: maps custom-audience id → audience_id so past-customer EXCLUSION survives", () => {
    const structure = buildSalesPlan(BASE);
    // Sanity: builder put the past-customers exclusion on prospecting as {id,...}
    const builderExcluded = structure.ad_sets[0].targeting.excluded_custom_audiences;
    expect(builderExcluded[0].id).toBe("6000001");

    const plan = structureToProposedPlan(structure, { objective: "OUTCOME_SALES" });
    const excluded = plan.campaigns[0].ad_sets[0].targeting.excluded_custom_audiences;
    expect(excluded[0].audience_id).toBe("6000001"); // id → audience_id, not dropped
  });

  it("end-to-end: converter output flows through llmPlanToPlanData with exclusion intact", () => {
    const structure = buildSalesPlan(BASE);
    const proposed = structureToProposedPlan(structure, { objective: "OUTCOME_SALES" });
    const planData = llmPlanToPlanData(proposed, {});
    const adSet = planData.campaigns[0].ad_sets[0];
    // translateAdSet reads audience_id; if the converter hadn't mapped it, this
    // would be undefined and exclude_existing_customers would be false.
    expect(adSet.targeting.excluded_custom_audiences[0].id).toBe("6000001");
    expect(adSet.exclude_existing_customers).toBe(true);
    expect(planData.campaigns[0].objective).toBe("OUTCOME_SALES");
  });

  it("carries the lookalike custom audience through as a targeting signal", () => {
    const structure = buildSalesPlan(BASE);
    const plan = structureToProposedPlan(structure, { objective: "OUTCOME_SALES" });
    const ca = plan.campaigns[0].ad_sets[0].targeting.custom_audiences;
    expect(ca.find((a) => a.audience_id === "6000003")).toBeTruthy(); // lookalike id preserved
  });

  it("retention ad set (when present) maps to audience_role retention + advantage_audience off", () => {
    const structure = buildSalesPlan(BASE); // 2-ad-set fixture
    const plan = structureToProposedPlan(structure, { objective: "OUTCOME_SALES" });
    const retention = plan.campaigns[0].ad_sets.find((a) => a.audience_role === "retention");
    expect(retention).toBeTruthy();
    expect(retention.targeting.advantage_audience).toBe(false);
  });

  it("defaults to CBO (campaign budget + CBO delivery type) when budget_control is unset", () => {
    const structure = buildSalesPlan(BASE);
    const c = structureToProposedPlan(structure, { objective: "OUTCOME_SALES" }).campaigns[0];
    expect(c.budget_level).toBe("campaign");
    expect(c.delivery_type).toBe("MANUAL_CBO_ADVANTAGE_AUDIENCE");
  });

  it("honors the strategist's ABO choice (ad-set budget + ABO delivery type)", () => {
    const structure = buildSalesPlan(BASE);
    const c = structureToProposedPlan(structure, {
      objective: "OUTCOME_SALES",
      budget_control: "abo",
    }).campaigns[0];
    expect(c.budget_level).toBe("adset");
    expect(c.delivery_type).toBe("MANUAL_ABO_ADVANTAGE_AUDIENCE");
    // ABO still carries per-ad-set budgets (from the split), so push can place
    // spend on each ad set — the retention split can't be starved by Meta.
    expect(c.ad_sets.every((a) => typeof a.budget_cents === "number")).toBe(true);
  });

  it("handles lifetime budgets (budget_cents from lifetime_budget_cents)", () => {
    const structure = buildSalesPlan({ ...BASE, budget: { period: "lifetime", lifetime_budget_cents: 700000 } });
    const plan = structureToProposedPlan(structure, { objective: "OUTCOME_SALES" });
    expect(plan.campaigns[0].budget_period).toBe("lifetime");
    expect(plan.campaigns[0].budget_cents).toBe(700000);
  });

  it("normalizes string restraint_reasons to {not_doing, reason}", () => {
    const structure = buildSalesPlan(BASE);
    const plan = structureToProposedPlan(structure, { objective: "OUTCOME_SALES", restraint_reasons: ["No retargeting yet"] });
    expect(plan.restraint_reasons[0]).toEqual({ not_doing: "No retargeting yet", reason: "No retargeting yet" });
  });
});
