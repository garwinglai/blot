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
    expect(structure.economics.aov_cents).toBe(4500);
    // past-customer exclusion present on prospecting ad set
    expect(structure.ad_sets[0].targeting.excluded_custom_audiences[0].id).toBe("6000001");
  });
});
