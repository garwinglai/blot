import { describe, it, expect } from "vitest";
import { llmPlanToPlanData } from "../llmPlanToPlanData";

function makeLlmPlan(overrides = {}) {
  return {
    campaigns: [{
      purpose: "combined",
      campaign_role: "combined",
      objective: "OUTCOME_SALES",
      delivery_type: "MANUAL_CBO_ADVANTAGE_AUDIENCE",
      catalog_id: null,
      budget_level: "campaign",
      budget_cents: 5000,
      budget_period: "daily",
      budget_pct_of_plan: 100,
      special_ad_categories: [],
      ad_sets: [{
        name: "Cold prospecting",
        audience_role: "cold",
        targeting: {
          geo: { countries: ["US"] },
          age: { min: 18, max: 65 },
          advantage_audience: true,
          custom_audiences: [],
          excluded_custom_audiences: [{ audience_id: "aud_past", reason: "skip past buyers" }],
        },
        optimization_event: "INITIATE_CHECKOUT",
        billing_event: "IMPRESSIONS",
        bid_strategy: "LOWEST_COST_WITHOUT_CAP",
        budget_split_pct: 100,
        budget_cents: 5000,
        creative_brief: { angle_themes: ["lifestyle"], ad_count: 8, format_preference: "mixed", primary_cta: "SHOP_NOW", messaging_constraints: [] },
        kill_rules: { ad_level: { spend_multiplier_no_conversion: 3, action: "pause" }, ad_set_level: { cpa_over_target_for_days: 7, multiplier: 1.5, action: "pause" } },
        refresh_cadence_days: 14,
      }],
    }],
    hypothesis_bet: "Capture purchase intent broadly",
    restraint_reasons: [],
    decision_log: [{ key: "delivery_type_choice", choice: "MANUAL_CBO_ADVANTAGE_AUDIENCE", considered: ["ASC"], reason: "no catalog" }],
    ...overrides,
  };
}

function makeCtx() {
  return {
    workingDraft: {
      user_inputs: {
        product_id_choice: "prod_1",
        budget_intent: { amount_cents: 5000, period: "daily", duration_days: 14, start_date: "2026-05-15" },
        sub_niche_choice: null,
      },
    },
    contextSnapshot: {
      business: {
        products: [{ id: "prod_1", name: "Snowboard", aov_cents: 75000, margin_pct: 30, landing_page_url: "https://x.com/p" }],
      },
    },
    decisionContext: {
      recommendation: {
        primary_path: {
          target_cpa_cents: 1260,
          break_even_cpa_cents: 1800,
          expected_outcome: { projected_cpa_cents: 1500, source: "layer_1_past_meta_ad_sets", confidence: "moderate" },
        },
        restraint_reasons: [{ not_doing: "PURCHASE optimization", reason: "Pixel has 0 events" }],
      },
    },
    computeBudgetRec: {
      target_cpa_cents: 1260,
      break_even_cpa_cents: 1800,
      projected_cpa_cents: 1500,
      projected_confidence: "moderate",
    },
  };
}

describe("llmPlanToPlanData", () => {
  it("returns null for null input", () => {
    expect(llmPlanToPlanData(null)).toBeNull();
    expect(llmPlanToPlanData({ campaigns: null })).toBeNull();
  });

  it("translates a simple LLM plan to plan_data shape", () => {
    const plan = llmPlanToPlanData(makeLlmPlan(), makeCtx());
    expect(plan.plan_version).toBe("5.0");
    expect(plan.objective).toBe("OUTCOME_SALES");
    expect(plan.campaigns).toHaveLength(1);
    expect(plan.daily_budget_cents).toBe(5000);
    expect(plan.budget_period).toBe("daily");
  });

  it("maps ASC delivery_type to ADVANTAGE_PLUS structure_type", () => {
    const plan = llmPlanToPlanData(
      makeLlmPlan({ campaigns: [{ ...makeLlmPlan().campaigns[0], delivery_type: "ADVANTAGE_PLUS_SHOPPING", catalog_id: "cat_123" }] }),
      makeCtx(),
    );
    expect(plan.campaigns[0].structure_type).toBe("ADVANTAGE_PLUS");
    expect(plan.campaigns[0].delivery_type).toBe("ADVANTAGE_PLUS_SHOPPING");
    expect(plan.campaigns[0].catalog_id).toBe("cat_123");
  });

  it("maps MANUAL delivery_type to MANUAL structure_type", () => {
    const plan = llmPlanToPlanData(makeLlmPlan(), makeCtx());
    expect(plan.campaigns[0].structure_type).toBe("MANUAL");
  });

  it("translates ad_set targeting into legacy shape (countries, age, advantage_audience, excluded_custom_audiences)", () => {
    const plan = llmPlanToPlanData(makeLlmPlan(), makeCtx());
    const adset = plan.campaigns[0].ad_sets[0];
    expect(adset.targeting.countries).toEqual(["US"]);
    expect(adset.targeting.age_min).toBe(18);
    expect(adset.targeting.age_max).toBe(65);
    expect(adset.targeting.advantage_audience).toBe(true);
    expect(adset.targeting.excluded_custom_audiences).toEqual([{ id: "aud_past" }]);
    expect(adset.exclude_existing_customers).toBe(true);
  });

  it("sets exclude_existing_customers false when no excluded audiences", () => {
    const llmPlan = makeLlmPlan();
    llmPlan.campaigns[0].ad_sets[0].targeting.excluded_custom_audiences = [];
    const plan = llmPlanToPlanData(llmPlan, makeCtx());
    expect(plan.campaigns[0].ad_sets[0].exclude_existing_customers).toBe(false);
  });

  it("populates target_cpa, break_even_cpa, expected_cpa from decisionContext", () => {
    const plan = llmPlanToPlanData(makeLlmPlan(), makeCtx());
    expect(plan.target_cpa_cents).toBe(1260);
    expect(plan.break_even_cpa_cents).toBe(1800);
    expect(plan.expected_cpa_cents).toBe(1500);
    expect(plan.expected_cpa_confidence).toBe("moderate");
    expect(plan.expected_cpa_source).toBe("layer_1_past_meta_ad_sets");
  });

  it("falls back to computeBudgetRec when decisionContext is missing", () => {
    const ctx = makeCtx();
    delete ctx.decisionContext;
    const plan = llmPlanToPlanData(makeLlmPlan(), ctx);
    expect(plan.target_cpa_cents).toBe(1260);
    expect(plan.expected_cpa_cents).toBe(1500);
  });

  it("includes hypothesis_bet + restraint_reasons", () => {
    const plan = llmPlanToPlanData(makeLlmPlan({
      hypothesis_bet: "test hypothesis",
      restraint_reasons: [{ not_doing: "X", reason: "because Y" }],
    }), makeCtx());
    expect(plan.hypothesis_bet).toBe("test hypothesis");
    expect(plan.restraint_reasons).toEqual([{ not_doing: "X", reason: "because Y" }]);
  });

  it("merges LLM decision_log with decision_context restraints", () => {
    const plan = llmPlanToPlanData(makeLlmPlan(), makeCtx());
    expect(plan.decision_log.length).toBeGreaterThanOrEqual(2);
    const llmEntry = plan.decision_log.find((e) => e.key === "delivery_type_choice");
    const restraint = plan.decision_log.find((e) => e.key === "restraint");
    expect(llmEntry).toBeDefined();
    expect(restraint).toBeDefined();
    expect(restraint.source).toBe("decision_context");
  });

  it("populates product_focus from chosen product", () => {
    const plan = llmPlanToPlanData(makeLlmPlan(), makeCtx());
    expect(plan.product_focus).toEqual({
      id: "prod_1",
      name: "Snowboard",
      aov_cents: 75000,
      margin_pct: 30,
      landing_url: "https://x.com/p",
    });
  });

  it("generates ad_set_id_local for downstream ad assignment", () => {
    const plan = llmPlanToPlanData(makeLlmPlan(), makeCtx());
    expect(plan.campaigns[0].ad_sets[0].ad_set_id_local).toBe("local_cold_0");
  });
});
