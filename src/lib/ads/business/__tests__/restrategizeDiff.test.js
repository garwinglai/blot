import { describe, it, expect } from "vitest";
import {
  hasStrategicEdit,
  syncDraftFromPlan,
  diffStrategyAgainstPlan,
  rethinkSuggestionToApply,
  shouldSkipDegradedStructureRegen,
  reconstructWorkingDraftFromPlan,
} from "../restrategizeDiff";

describe("reconstructWorkingDraftFromPlan", () => {
  it("synthesizes user_inputs from plan_data when no working_draft exists", () => {
    const pd = {
      product_focus: { product_id: "prod_1", landing_page_url: "https://ex.com/p" },
      pixel_id: "px_9",
      page_id: "pg_9",
      audience: { customer_list_audience_id: "aud_3" },
      campaigns: [{ ad_sets: [{ ads_per_ad_set: 3 }] }],
    };
    const ui = reconstructWorkingDraftFromPlan(pd).user_inputs;
    expect(ui.product_id_choice).toBe("prod_1");
    expect(ui.pixel_id_choice).toBe("px_9");
    expect(ui.page_id_choice).toBe("pg_9");
    expect(ui.customer_list_choice).toBe("aud_3");
    expect(ui.agreed_ad_count).toBe(3);
    expect(ui.landing_page_url).toBe("https://ex.com/p");
    expect(ui.budget_intent).toEqual({});
  });

  it("is null-safe on an empty plan", () => {
    const ui = reconstructWorkingDraftFromPlan({}).user_inputs;
    expect(ui.product_id_choice).toBeNull();
    expect(ui.budget_intent).toEqual({});
  });
});

describe("shouldSkipDegradedStructureRegen", () => {
  it("never skips when the flag is off (legacy behavior)", () => {
    expect(shouldSkipDegradedStructureRegen({ objective: "SALES" }, { objective: "SALES" }, false)).toBe(false);
  });

  it("skips when flag on and objective is unchanged (rethink drives it)", () => {
    expect(shouldSkipDegradedStructureRegen({ objective: "SALES" }, { objective: "SALES" }, true)).toBe(true);
  });

  it("does NOT skip when the objective changed (rebuild needed to stay pushable)", () => {
    expect(shouldSkipDegradedStructureRegen({ objective: "SALES" }, { objective: "LEADS" }, true)).toBe(false);
  });
});

describe("hasStrategicEdit", () => {
  it("returns true when a strategic field (budget) changes", () => {
    expect(hasStrategicEdit({ budget_cents: 5000 }, { budget_cents: 3000 })).toBe(true);
  });

  it("returns false for a cosmetic edit (campaign_name)", () => {
    expect(hasStrategicEdit({ campaign_name: "A" }, { campaign_name: "B" })).toBe(false);
  });

  it("returns true when region (targeting geo) changes", () => {
    const geo = (c) => ({ campaigns: [{ ad_sets: [{ targeting: { geo_locations: { countries: [c] } } }] }] });
    expect(hasStrategicEdit(geo("US"), geo("CA"))).toBe(true);
  });

  it("returns false when nothing strategic changed", () => {
    const p = { budget_cents: 5000, objective: "OUTCOME_SALES" };
    expect(hasStrategicEdit(p, { ...p })).toBe(false);
  });

  it("triggers on budget control (CBO to ABO)", () => {
    expect(hasStrategicEdit({ budget_level: "campaign" }, { budget_level: "adset" })).toBe(true);
  });

  it("triggers on lead destination and spend cap", () => {
    expect(hasStrategicEdit({ lead_conversion_location: "WEBSITE" }, { lead_conversion_location: "INSTANT_FORM" })).toBe(true);
    expect(hasStrategicEdit({ spend_cap_cents: null }, { spend_cap_cents: 500000 })).toBe(true);
  });

  it("triggers on bid strategy at campaign level (CBO shape)", () => {
    const cbo = (bid) => ({ campaigns: [{ bid_strategy: bid }] });
    expect(hasStrategicEdit(cbo("LOWEST_COST_WITHOUT_CAP"), cbo("COST_CAP"))).toBe(true);
  });
});

describe("syncDraftFromPlan", () => {
  it("syncs edited economic inputs onto the working draft without mutating it", () => {
    const draft = { user_inputs: { budget_intent: { amount_cents: 5000, period: "daily" } } };
    const planData = {
      budget_cents: 3000,
      budget_period: "daily",
      schedule: { duration_days: 21 },
      margin_percent: 40,
      aov_cents: 8000,
      objective: "OUTCOME_LEADS",
    };
    const next = syncDraftFromPlan(draft, planData);
    expect(next.user_inputs.budget_intent.amount_cents).toBe(3000);
    expect(next.user_inputs.budget_intent.duration_days).toBe(21);
    expect(next.user_inputs.margin_override_pct).toBe(40);
    expect(next.user_inputs.aov_override_cents).toBe(8000);
    expect(next.user_inputs.objective_preference).toBe("LEADS");
    // original untouched
    expect(draft.user_inputs.budget_intent.amount_cents).toBe(5000);
  });

  it("uses daily_budget_cents (not the lifetime mirror) for a daily budget", () => {
    const draft = { user_inputs: { budget_intent: { period: "daily" } } };
    const next = syncDraftFromPlan(draft, {
      budget_period: "daily",
      daily_budget_cents: 2000,
      budget_cents: 28000, // lifetime mirror (2000 × 14) — must NOT be used for daily
    });
    expect(next.user_inputs.budget_intent.amount_cents).toBe(2000);
  });

  it("uses budget_cents for a lifetime budget", () => {
    const next = syncDraftFromPlan(
      { user_inputs: {} },
      { budget_period: "lifetime", budget_cents: 50000, daily_budget_cents: 3500 },
    );
    expect(next.user_inputs.budget_intent.amount_cents).toBe(50000);
    expect(next.user_inputs.budget_intent.period).toBe("lifetime");
  });
});

describe("diffStrategyAgainstPlan", () => {
  const planData = {
    optimization_event: "PURCHASE",
    campaigns: [
      {
        ad_sets: [
          { ads_per_ad_set: 2, optimization_event: "PURCHASE" },
          { ads_per_ad_set: 2, optimization_event: "PURCHASE" },
        ],
      },
    ],
  };

  it("surfaces fewer ad sets, fewer ads, and a shallower event with reasons", () => {
    const structure = {
      ad_sets: [{ ads_per_ad_set: 3, optimization_event: "ADD_TO_CART" }],
      audit: { entries: [{ key: "ad_set_count", explanation: "budget too low for a 2nd set" }] },
    };
    const choice = { bet: "run lean and concentrate spend", conversion_event: "ADD_TO_CART" };
    const out = diffStrategyAgainstPlan({ choice, structure, planData });

    expect(out).toEqual([
      { field: "ad_set_count", from: 2, to: 1, reason: "budget too low for a 2nd set" },
      { field: "ad_count", from: 4, to: 3, reason: "run lean and concentrate spend" },
      { field: "optimization_event", from: "PURCHASE", to: "ADD_TO_CART", reason: "run lean and concentrate spend" },
    ]);
  });

  it("returns no suggestions when the strategist agrees with the current plan", () => {
    const structure = {
      ad_sets: [
        { ads_per_ad_set: 2, optimization_event: "PURCHASE" },
        { ads_per_ad_set: 2, optimization_event: "PURCHASE" },
      ],
      audit: { entries: [] },
    };
    const choice = { bet: "keep it", conversion_event: "PURCHASE" };
    expect(diffStrategyAgainstPlan({ choice, structure, planData })).toEqual([]);
  });
});

describe("rethinkSuggestionToApply", () => {
  it("maps a shallower event to an optimization_event change", () => {
    expect(rethinkSuggestionToApply({ field: "optimization_event", from: "PURCHASE", to: "ADD_TO_CART" }))
      .toEqual({ field: "optimization_event", new_value: "ADD_TO_CART" });
  });

  it("maps ad_count to a test_ads change", () => {
    expect(rethinkSuggestionToApply({ field: "ad_count", from: 4, to: 3 }))
      .toEqual({ field: "test_ads", new_value: 3 });
  });

  it("maps an ad-set DECREASE to set_ad_set_count", () => {
    expect(rethinkSuggestionToApply({ field: "ad_set_count", from: 2, to: 1 }))
      .toEqual({ field: "set_ad_set_count", new_value: 1 });
  });

  it("returns null for an ad-set GROWTH (needs new ads)", () => {
    expect(rethinkSuggestionToApply({ field: "ad_set_count", from: 1, to: 2 })).toBeNull();
  });

  it("returns null for unknown fields", () => {
    expect(rethinkSuggestionToApply({ field: "campaign_name", from: "a", to: "b" })).toBeNull();
    expect(rethinkSuggestionToApply(null)).toBeNull();
  });
});
