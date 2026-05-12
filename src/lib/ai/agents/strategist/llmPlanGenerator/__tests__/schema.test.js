import { describe, it, expect } from "vitest";
import { PlanOutputSchema, detectNumericLeak } from "../schema";

function validPlan() {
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
        name: "Test ad set",
        audience_role: "cold",
        targeting: {
          geo: { countries: ["US"] },
          age: { min: 18, max: 65 },
          advantage_audience: true,
          custom_audiences: [],
          excluded_custom_audiences: [],
        },
        optimization_event: "INITIATE_CHECKOUT",
        billing_event: "IMPRESSIONS",
        bid_strategy: "LOWEST_COST_WITHOUT_CAP",
        budget_split_pct: 100,
        budget_cents: 5000,
        creative_brief: {
          angle_themes: ["lifestyle"],
          ad_count: 8,
          format_preference: "mixed",
          primary_cta: "SHOP_NOW",
          messaging_constraints: [],
        },
        kill_rules: {
          ad_level: { spend_multiplier_no_conversion: 3.0, action: "pause" },
          ad_set_level: { cpa_over_target_for_days: 7, multiplier: 1.5, action: "pause" },
        },
        refresh_cadence_days: 14,
      }],
    }],
    hypothesis_bet: "Capture purchase intent via broad targeting",
    restraint_reasons: [],
    decision_log: [{
      key: "delivery_type_choice",
      choice: "MANUAL_CBO_ADVANTAGE_AUDIENCE",
      considered: ["ADVANTAGE_PLUS_SHOPPING"],
      reason: "No catalog synced",
    }],
  };
}

describe("PlanOutputSchema", () => {
  it("accepts a fully-valid plan", () => {
    const result = PlanOutputSchema.safeParse(validPlan());
    expect(result.success).toBe(true);
  });

  it("rejects a plan missing campaigns", () => {
    const p = validPlan();
    p.campaigns = [];
    const result = PlanOutputSchema.safeParse(p);
    expect(result.success).toBe(false);
  });

  it("rejects an unknown delivery_type", () => {
    const p = validPlan();
    p.campaigns[0].delivery_type = "MAGIC_CAMPAIGN_TYPE";
    const result = PlanOutputSchema.safeParse(p);
    expect(result.success).toBe(false);
  });

  it("rejects an unknown optimization_event", () => {
    const p = validPlan();
    p.campaigns[0].ad_sets[0].optimization_event = "MAGIC_EVENT";
    const result = PlanOutputSchema.safeParse(p);
    expect(result.success).toBe(false);
  });

  it("rejects an ad set missing creative_brief", () => {
    const p = validPlan();
    delete p.campaigns[0].ad_sets[0].creative_brief;
    const result = PlanOutputSchema.safeParse(p);
    expect(result.success).toBe(false);
  });

  it("rejects empty geo.countries", () => {
    const p = validPlan();
    p.campaigns[0].ad_sets[0].targeting.geo.countries = [];
    const result = PlanOutputSchema.safeParse(p);
    expect(result.success).toBe(false);
  });

  it("rejects geo country code not 2 chars", () => {
    const p = validPlan();
    p.campaigns[0].ad_sets[0].targeting.geo.countries = ["USA"];
    const result = PlanOutputSchema.safeParse(p);
    expect(result.success).toBe(false);
  });

  it("rejects age range outside 13-65", () => {
    const p = validPlan();
    p.campaigns[0].ad_sets[0].targeting.age = { min: 10, max: 99 };
    const result = PlanOutputSchema.safeParse(p);
    expect(result.success).toBe(false);
  });

  it("rejects negative budget", () => {
    const p = validPlan();
    p.campaigns[0].ad_sets[0].budget_cents = -100;
    const result = PlanOutputSchema.safeParse(p);
    expect(result.success).toBe(false);
  });

  it("rejects empty decision_log", () => {
    const p = validPlan();
    p.decision_log = [];
    const result = PlanOutputSchema.safeParse(p);
    expect(result.success).toBe(false);
  });

  it("accepts an ASC plan with catalog_id set", () => {
    const p = validPlan();
    p.campaigns[0].delivery_type = "ADVANTAGE_PLUS_SHOPPING";
    p.campaigns[0].catalog_id = "cat_123";
    const result = PlanOutputSchema.safeParse(p);
    expect(result.success).toBe(true);
  });

  it("accepts excluded_custom_audiences with id+reason", () => {
    const p = validPlan();
    p.campaigns[0].ad_sets[0].targeting.excluded_custom_audiences = [
      { audience_id: "aud_xyz", reason: "Past customers" },
    ];
    const result = PlanOutputSchema.safeParse(p);
    expect(result.success).toBe(true);
  });
});

describe("detectNumericLeak", () => {
  it("catches dollar amounts", () => {
    expect(detectNumericLeak("Bet $50/day broad targeting")).toBe(true);
    expect(detectNumericLeak("$5 CPA target")).toBe(true);
  });

  it("catches percentages", () => {
    expect(detectNumericLeak("20% margin gives us room")).toBe(true);
    expect(detectNumericLeak("hit 30% CTR")).toBe(true);
  });

  it("catches ad-jargon-with-numbers", () => {
    expect(detectNumericLeak("target a 5 cpa")).toBe(true);
    expect(detectNumericLeak("hit 3 roas")).toBe(true);
    expect(detectNumericLeak("CPM under 10 cpm")).toBe(true);
  });

  it("does NOT flag plain English with no numerics", () => {
    expect(detectNumericLeak("Capture purchase intent via broad targeting")).toBe(false);
    expect(detectNumericLeak("Test creative angles for the lifestyle audience")).toBe(false);
  });

  it("returns false for null/empty/non-string", () => {
    expect(detectNumericLeak(null)).toBe(false);
    expect(detectNumericLeak("")).toBe(false);
    expect(detectNumericLeak(123)).toBe(false);
    expect(detectNumericLeak(undefined)).toBe(false);
  });
});
