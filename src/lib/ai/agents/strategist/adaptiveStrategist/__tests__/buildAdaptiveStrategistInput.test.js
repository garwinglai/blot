import { describe, it, expect } from "vitest";
import { buildAdaptiveStrategistInput } from "../buildAdaptiveStrategistInput";

const PRODUCT = {
  id: "prod_1",
  name: "Blackthorn Candle",
  price_cents: 4500,
  margin_pct: 55,
  aov_cents: null,
  image_url: "https://x/y.jpg",
};

const CONTEXT = {
  business: {
    name: "Acme Candles",
    products: [PRODUCT],
    cohort: { size: 1450, repeat_rate: 0.34, match_count: null },
  },
  meta: {
    pixel_id: "px_99",
    audiences: [
      {
        id: "aud_1",
        name: "Acme Customers",
        past_customers_audience_id: "6000001",
        lookalike_audience_id: "6000003",
      },
    ],
  },
};

const DRAFT = {
  user_inputs: {
    product_id_choice: "prod_1",
    budget_intent: { amount_cents: 50000, period: "daily", start_date: "2026-04-25", duration_days: 14 },
    geo_intent: { country: "US", states: [] },
    customer_list_choice: "aud_1",
  },
};

describe("buildAdaptiveStrategistInput — assemble builderInput + economics (wire-in increment 2)", () => {
  it("builds product_focus from the chosen product with AOV cascade", () => {
    const { builderInput } = buildAdaptiveStrategistInput({ workingDraft: DRAFT, contextSnapshot: CONTEXT });
    expect(builderInput.product_focus.product_id).toBe("prod_1");
    expect(builderInput.product_focus.name).toBe("Blackthorn Candle");
    expect(builderInput.product_focus.price_cents).toBe(4500);
    expect(builderInput.product_focus.margin_percent).toBe(55);
    expect(builderInput.brand_name).toBe("Acme Candles");
  });

  it("derives economics value-per-conversion from AOV cascade (override > aov_cents > price_cents)", () => {
    const { economics } = buildAdaptiveStrategistInput({ workingDraft: DRAFT, contextSnapshot: CONTEXT });
    expect(economics.valuePerConversionCents).toBe(4500);
    expect(economics.marginPercent).toBe(55);
    expect(economics.contributionBufferPct).toBe(0.30);

    const withOverride = buildAdaptiveStrategistInput({
      workingDraft: { user_inputs: { ...DRAFT.user_inputs, aov_override_cents: 9900 } },
      contextSnapshot: CONTEXT,
    });
    expect(withOverride.economics.valuePerConversionCents).toBe(9900);
  });

  it("maps a daily budget intent to builder budget shape", () => {
    const { builderInput } = buildAdaptiveStrategistInput({ workingDraft: DRAFT, contextSnapshot: CONTEXT });
    expect(builderInput.budget).toEqual({ period: "daily", daily_budget_cents: 50000, lifetime_budget_cents: null });
    expect(builderInput.schedule.duration_days).toBe(14);
  });

  it("maps a lifetime budget intent to lifetime_budget_cents", () => {
    const draft = { user_inputs: { ...DRAFT.user_inputs, budget_intent: { amount_cents: 700000, period: "lifetime", duration_days: 14 } } };
    const { builderInput } = buildAdaptiveStrategistInput({ workingDraft: draft, contextSnapshot: CONTEXT });
    expect(builderInput.budget).toEqual({ period: "lifetime", daily_budget_cents: null, lifetime_budget_cents: 700000 });
  });

  it("MONEY-CRITICAL: resolves customer_list_audiences (past-customer id) from the chosen list", () => {
    const { builderInput } = buildAdaptiveStrategistInput({ workingDraft: DRAFT, contextSnapshot: CONTEXT });
    expect(builderInput.customer_list_audiences.past_customers_audience_id).toBe("6000001");
    expect(builderInput.customer_list_audiences.lookalike_audience_id).toBe("6000003");
    expect(builderInput.customer_list_audiences.list_name).toBe("Acme Customers");
  });

  it("returns null customer_list_audiences for cold prospecting", () => {
    const draft = { user_inputs: { ...DRAFT.user_inputs, customer_list_choice: "cold_prospecting" } };
    const { builderInput } = buildAdaptiveStrategistInput({ workingDraft: draft, contextSnapshot: CONTEXT });
    expect(builderInput.customer_list_audiences).toBeNull();
  });

  it("sources pixel from the user choice then the account pixel", () => {
    const fromChoice = buildAdaptiveStrategistInput({
      workingDraft: { user_inputs: { ...DRAFT.user_inputs, pixel_id_choice: "px_chosen" } },
      contextSnapshot: CONTEXT,
    });
    expect(fromChoice.builderInput.pixel_id).toBe("px_chosen");
    const fromAccount = buildAdaptiveStrategistInput({ workingDraft: DRAFT, contextSnapshot: CONTEXT });
    expect(fromAccount.builderInput.pixel_id).toBe("px_99");
  });

  it("never throws on empty inputs", () => {
    expect(() => buildAdaptiveStrategistInput({})).not.toThrow();
    const { builderInput, economics } = buildAdaptiveStrategistInput({});
    expect(builderInput.brand_name).toBe("Campaign");
    expect(economics.valuePerConversionCents).toBeNull();
  });

  it("recommends WEBSITE (with a rationale) when there's a pixel AND a landing page", () => {
    const draft = { user_inputs: { ...DRAFT.user_inputs, landing_page_url: "https://acme.com/lp" } };
    const { builderInput } = buildAdaptiveStrategistInput({ workingDraft: draft, contextSnapshot: CONTEXT });
    expect(builderInput.conversion_location).toBe("WEBSITE"); // pixel + landing page
    expect(builderInput.conversion_location_rationale).toMatch(/own the lead data|retarget/i);
    expect(builderInput.has_crm_quality_signal).toBe(false);
  });

  it("recommends INSTANT_FORM when a pixel exists but there's no landing page (can't optimize a site form)", () => {
    const { builderInput } = buildAdaptiveStrategistInput({ workingDraft: DRAFT, contextSnapshot: CONTEXT });
    expect(builderInput.conversion_location).toBe("INSTANT_FORM");
  });

  it("honors an explicit conversion_location override (no rationale — it's the user's call)", () => {
    const draft = { user_inputs: { ...DRAFT.user_inputs, conversion_location_choice: "INSTANT_FORM", landing_page_url: "https://acme.com/lp" } };
    const { builderInput } = buildAdaptiveStrategistInput({ workingDraft: draft, contextSnapshot: CONTEXT });
    expect(builderInput.conversion_location).toBe("INSTANT_FORM");
    expect(builderInput.conversion_location_rationale).toBeNull();
  });

  it("falls back to INSTANT_FORM + account page when no pixel (lead-gen business)", () => {
    const serviceCtx = {
      business: { name: "Northwind Tax", products: [], cohort: null },
      meta: { pixel_id: null, page_id: "pg_1", audiences: [] },
    };
    const serviceDraft = {
      user_inputs: {
        budget_intent: { amount_cents: 8000, period: "daily", duration_days: 30 },
        geo_intent: { country: "US" },
        customer_list_choice: "cold_prospecting",
        deal_value_cents: 300000, // $3,000 engagement
        close_rate_pct: 20, // 20% of leads close
        margin_override_pct: 80,
      },
    };
    const { builderInput, economics } = buildAdaptiveStrategistInput({ workingDraft: serviceDraft, contextSnapshot: serviceCtx });
    expect(builderInput.conversion_location).toBe("INSTANT_FORM"); // no pixel
    expect(builderInput.page_id).toBe("pg_1");
    // lead value = deal_value × close_rate = 300000 × 0.20 = 60000 ($600/lead)
    expect(economics.valuePerConversionCents).toBe(60000);
    expect(builderInput.product_focus.price_cents).toBe(60000);
    expect(economics.marginPercent).toBe(80);
  });

  it("accepts a direct lead_value_cents over deal × close", () => {
    const { economics } = buildAdaptiveStrategistInput({
      workingDraft: { user_inputs: { lead_value_cents: 25000, deal_value_cents: 300000, close_rate_pct: 20 } },
      contextSnapshot: { business: { products: [] }, meta: {} },
    });
    expect(economics.valuePerConversionCents).toBe(25000);
  });

  it("LEADS value resolves to null (volume-first) when no lead economics provided", () => {
    const { economics } = buildAdaptiveStrategistInput({
      workingDraft: { user_inputs: { budget_intent: { amount_cents: 8000, period: "daily" } } },
      contextSnapshot: { business: { products: [] }, meta: {} },
    });
    expect(economics.valuePerConversionCents).toBeNull();
  });
});

describe("buildAdaptiveStrategistInput — feeds buildLeadsPlan without divergence", () => {
  it("assembled lead-gen input runs through buildLeadsPlan and yields a grounded target CPL", async () => {
    const { buildLeadsPlan } = await import("@/lib/ads/plan/buildLeadsPlan");
    const serviceCtx = { business: { name: "Northwind Tax", products: [], cohort: null }, meta: { pixel_id: null, page_id: "pg_1", audiences: [] } };
    const serviceDraft = {
      user_inputs: {
        budget_intent: { amount_cents: 8000, period: "daily", duration_days: 30 },
        geo_intent: { country: "US" },
        customer_list_choice: "cold_prospecting",
        deal_value_cents: 300000, close_rate_pct: 20, margin_override_pct: 80,
      },
    };
    const { builderInput } = buildAdaptiveStrategistInput({ workingDraft: serviceDraft, contextSnapshot: serviceCtx });
    const structure = buildLeadsPlan(builderInput);
    // target CPL = lead_value 60000 × margin 0.80 × (1 - 0.30 buffer) = 33600
    expect(structure.economics.target_cpa_cents).toBe(33600);
    expect(structure.campaign.objective).toBe("OUTCOME_LEADS");
  });
});

// Integration guard: the assembled input, when SALES is chosen, must produce a
// buildSalesPlan structure equal to calling buildSalesPlan with the same logical
// inputs — i.e. the assembler doesn't silently drop/rename fields the builder reads.
describe("buildAdaptiveStrategistInput — feeds buildSalesPlan without divergence", () => {
  it("assembled builderInput runs through buildSalesPlan and yields the expected economics", async () => {
    const { buildSalesPlan } = await import("@/lib/ads/plan/buildSalesPlan");
    const { builderInput } = buildAdaptiveStrategistInput({ workingDraft: DRAFT, contextSnapshot: CONTEXT });
    const structure = buildSalesPlan(builderInput);
    // target_cpa = 4500 * 0.55 * 0.70 = 1732 (matches golden)
    expect(structure.economics.target_cpa_cents).toBe(1732);
    // The break-even base is the unit price (revenue_per_order_cents); aov_cents
    // holds the true basket AOV (null here — the product carries no basket AOV).
    expect(structure.economics.revenue_per_order_cents).toBe(4500);
    // past-customer exclusion present on prospecting ad set
    expect(structure.ad_sets[0].targeting.excluded_custom_audiences[0].id).toBe("6000001");
  });
});
