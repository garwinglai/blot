import { describe, it, expect } from "vitest";
import { buildMinimalSafePlan } from "../minimalSafeFallback";
import { PlanOutputSchema } from "../schema";

function makeContext({
  hasCatalog = false,
  catalogId = null,
  productId = "prod_1",
  audienceChoice = "cold_prospecting",
  audiences = [],
  budgetCents = 5000,
  geo = { countries: ["US"] },
} = {}) {
  return {
    workingDraft: {
      user_inputs: {
        product_id_choice: productId,
        budget_intent: { amount_cents: budgetCents, period: "daily" },
        geo_intent: geo,
        customer_list_choice: audienceChoice,
      },
    },
    contextSnapshot: {
      business: {
        industry: "Sports & Fitness",
        products: [{ id: productId, name: "Test Product", title: "Test Product" }],
      },
      meta: {
        audiences,
        product_catalog: { has_catalog: hasCatalog, catalog_id: catalogId },
      },
    },
  };
}

function makeRecommendation({
  deliveryType = "MANUAL_CBO_ADVANTAGE_AUDIENCE",
  optimizationEvent = "INITIATE_CHECKOUT",
  campaignStructure = "single_ad_set_advantage_plus_audience",
  adSetCount = 1,
} = {}) {
  return {
    primary_path: {
      campaign_structure: campaignStructure,
      delivery_type: deliveryType,
      optimization_event: optimizationEvent,
      ad_set_count: adSetCount,
      reasoning: "Test recommendation reasoning",
    },
    upgrade_paths: [],
    restraint_reasons: [],
  };
}

describe("buildMinimalSafePlan", () => {
  it("returns null when primary_path is no_viable_path", () => {
    const ctx = makeContext();
    const plan = buildMinimalSafePlan({
      decisionContext: { recommendation: makeRecommendation({ campaignStructure: "no_viable_path", adSetCount: 0 }) },
      workingDraft: ctx.workingDraft,
      contextSnapshot: ctx.contextSnapshot,
    });
    expect(plan).toBeNull();
  });

  it("returns null when decisionContext is missing", () => {
    const ctx = makeContext();
    expect(buildMinimalSafePlan({
      decisionContext: null,
      workingDraft: ctx.workingDraft,
      contextSnapshot: ctx.contextSnapshot,
    })).toBeNull();
  });

  it("synthesizes a Zod-valid plan from a normal recommendation", () => {
    const ctx = makeContext();
    const plan = buildMinimalSafePlan({
      decisionContext: { recommendation: makeRecommendation() },
      workingDraft: ctx.workingDraft,
      contextSnapshot: ctx.contextSnapshot,
    });
    const parsed = PlanOutputSchema.safeParse(plan);
    if (!parsed.success) {
      // Surface the issues in the assertion failure so we can debug.
      throw new Error("Zod validation failed: " + JSON.stringify(parsed.error.issues, null, 2));
    }
    expect(parsed.success).toBe(true);
  });

  it("uses CBO budget_level for CBO delivery_types", () => {
    const ctx = makeContext();
    const plan = buildMinimalSafePlan({
      decisionContext: { recommendation: makeRecommendation({ deliveryType: "MANUAL_CBO_ADVANTAGE_AUDIENCE" }) },
      workingDraft: ctx.workingDraft,
      contextSnapshot: ctx.contextSnapshot,
    });
    expect(plan.campaigns[0].budget_level).toBe("campaign");
  });

  it("uses ABO budget_level for ABO delivery_types", () => {
    const ctx = makeContext();
    const plan = buildMinimalSafePlan({
      decisionContext: { recommendation: makeRecommendation({ deliveryType: "MANUAL_ABO_ADVANTAGE_AUDIENCE" }) },
      workingDraft: ctx.workingDraft,
      contextSnapshot: ctx.contextSnapshot,
    });
    expect(plan.campaigns[0].budget_level).toBe("adset");
  });

  it("sets advantage_audience true for non-PLAIN delivery types", () => {
    const ctx = makeContext();
    const plan = buildMinimalSafePlan({
      decisionContext: { recommendation: makeRecommendation({ deliveryType: "MANUAL_CBO_ADVANTAGE_AUDIENCE" }) },
      workingDraft: ctx.workingDraft,
      contextSnapshot: ctx.contextSnapshot,
    });
    expect(plan.campaigns[0].ad_sets[0].targeting.advantage_audience).toBe(true);
  });

  it("sets advantage_audience false for PLAIN delivery types", () => {
    const ctx = makeContext();
    const plan = buildMinimalSafePlan({
      decisionContext: { recommendation: makeRecommendation({ deliveryType: "MANUAL_CBO_PLAIN" }) },
      workingDraft: ctx.workingDraft,
      contextSnapshot: ctx.contextSnapshot,
    });
    expect(plan.campaigns[0].ad_sets[0].targeting.advantage_audience).toBe(false);
  });

  it("injects past_customers_audience_id into excluded_custom_audiences when user picked an audience", () => {
    const ctx = makeContext({
      audienceChoice: "list_uuid_xyz",
      audiences: [{
        id: "list_uuid_xyz",
        name: "My customers",
        past_customers_audience_id: "meta_aud_999",
      }],
    });
    const plan = buildMinimalSafePlan({
      decisionContext: { recommendation: makeRecommendation() },
      workingDraft: ctx.workingDraft,
      contextSnapshot: ctx.contextSnapshot,
    });
    expect(plan.campaigns[0].ad_sets[0].targeting.excluded_custom_audiences).toEqual([
      expect.objectContaining({ audience_id: "meta_aud_999" }),
    ]);
  });

  it("does NOT inject exclusion when user picked cold_prospecting", () => {
    const ctx = makeContext({ audienceChoice: "cold_prospecting" });
    const plan = buildMinimalSafePlan({
      decisionContext: { recommendation: makeRecommendation() },
      workingDraft: ctx.workingDraft,
      contextSnapshot: ctx.contextSnapshot,
    });
    expect(plan.campaigns[0].ad_sets[0].targeting.excluded_custom_audiences).toEqual([]);
  });

  it("uses user's geo countries", () => {
    const ctx = makeContext({ geo: { countries: ["GB", "DE"], regions: [] } });
    const plan = buildMinimalSafePlan({
      decisionContext: { recommendation: makeRecommendation() },
      workingDraft: ctx.workingDraft,
      contextSnapshot: ctx.contextSnapshot,
    });
    expect(plan.campaigns[0].ad_sets[0].targeting.geo.countries).toEqual(["GB", "DE"]);
  });

  it("falls back to US when geo missing", () => {
    const ctx = makeContext({ geo: undefined });
    const plan = buildMinimalSafePlan({
      decisionContext: { recommendation: makeRecommendation() },
      workingDraft: ctx.workingDraft,
      contextSnapshot: ctx.contextSnapshot,
    });
    expect(plan.campaigns[0].ad_sets[0].targeting.geo.countries).toEqual(["US"]);
  });

  it("includes a fallback_used decision_log entry", () => {
    const ctx = makeContext();
    const plan = buildMinimalSafePlan({
      decisionContext: { recommendation: makeRecommendation() },
      workingDraft: ctx.workingDraft,
      contextSnapshot: ctx.contextSnapshot,
    });
    const fallbackEntry = plan.decision_log.find((e) => e.key === "fallback_used");
    expect(fallbackEntry).toBeDefined();
    expect(fallbackEntry.choice).toBe("minimal_safe_plan");
  });
});
