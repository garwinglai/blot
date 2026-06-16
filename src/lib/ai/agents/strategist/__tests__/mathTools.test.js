/**
 * Math tool execution tests — verify each tool's execute() returns a valid
 * JSON response with the expected shape. No LLM calls; pure deterministic.
 */

import { describe, it, expect } from "vitest";
import { createMathTools } from "../tools/mathTools";

// compute_break_even and compute_target_cpa read economics from resolvers,
// which now SOURCE-COUPLE AOV + margin to a single layer (product OR user
// override — never split across product/business). Test ctx must therefore
// pick a product with both fields set; account-level business_economics is
// no longer a fallback for product-specific math.
const ctx = {
  supabase: stubSupabase(),
  userId: "test-user",
  brandKit: { industry: "apparel" },
  workingDraft: {
    user_inputs: { product_id_choice: "test-prod" },
    blot_decisions: {},
  },
  contextSnapshot: {
    business: {
      name: "Test Co.",
      industry: "apparel",
      aov_cents: 10000,  // present but no longer consulted for product math
      margin_pct: 50,
      economics: { aov_cents: 10000, margin_pct: 50 },
      products: [
        {
          id: "test-prod",
          shopify_product_id: "test-prod",
          name: "Test product",
          price_cents: 10000,
          aov_cents: 10000,
          margin_pct: 50,
          product_type: "physical_product",
        },
      ],
    },
  },
};

function parseToolResult(json) {
  return JSON.parse(json);
}

describe("strategist math tools — execute", () => {
  const tools = createMathTools(ctx);

  it("compute_break_even returns CPA + ROAS for valid AOV/margin", async () => {
    // Param-less now — reads $100 / 50% from ctx.contextSnapshot.business.
    const out = await tools.compute_break_even.execute({});
    const parsed = parseToolResult(out);
    expect(parsed.ok).toBe(true);
    expect(parsed.break_even_cpa_cents).toBeGreaterThan(0);
    expect(parsed.break_even_roas).toBeGreaterThan(1);
    // 50% margin → break-even ROAS = 100/50 = 2
    expect(parsed.break_even_roas).toBeCloseTo(2, 1);
  });

  it("compute_min_daily_budget scales with target CPA", async () => {
    const low = await tools.compute_min_daily_budget.execute({ target_cpa_cents: 1000 });
    const high = await tools.compute_min_daily_budget.execute({ target_cpa_cents: 5000 });
    const lowVal = parseToolResult(low).min_daily_budget_cents;
    const highVal = parseToolResult(high).min_daily_budget_cents;
    expect(highVal).toBeGreaterThan(lowVal);
  });

  it("project_profitability returns full payload", async () => {
    const out = await tools.project_profitability.execute({
      daily_budget_cents: 5000,
      duration_days: 14,
      cpm_cents: 1500,
      ctr_pct: 1.2,
      cvr_pct: 1.8,
      aov_cents: 8000,
      margin_pct: 60,
    });
    const parsed = parseToolResult(out);
    expect(parsed.ok).toBe(true);
    // profitabilityCheck returns objects with predictions; assert structure exists.
    expect(typeof parsed === "object").toBe(true);
  });

  it("pick_optimization_event returns weekly-purchase FACTS, not a verdict", async () => {
    const out = await tools.pick_optimization_event.execute({
      daily_budget_cents: 5000,
      target_cpa_cents: 4000,
    });
    const parsed = parseToolResult(out);
    expect(parsed.ok).toBe(true);
    // $50/day at a $40 CPA → 5000*7/4000 = ~9 purchases/week, under the 50 floor.
    expect(parsed.projected_weekly_purchases).toBe(9);
    expect(parsed.learning_phase_weekly_threshold).toBe(50);
    expect(parsed.clears_learning_on_purchase).toBe(false);
    // No verdict field — the LLM reasons the event; the plan makes the binding call.
    expect(parsed.optimization_event).toBeUndefined();
  });

  it("get_seasonality_multiplier returns a number for a valid date", async () => {
    const out = await tools.get_seasonality_multiplier.execute({ industry: "apparel", iso_date: "2026-12-15" });
    const parsed = parseToolResult(out);
    expect(parsed.ok).toBe(true);
    expect(typeof parsed.multiplier).toBe("number");
  });
});

function stubSupabase() {
  const chain = {
    select: () => chain, eq: () => chain, in: () => chain,
    order: () => chain, limit: () => chain, not: () => chain, ilike: () => chain,
    maybeSingle: async () => ({ data: null }),
    single: async () => ({ data: null }),
    insert: () => chain, update: () => chain,
    then: (resolve) => resolve({ data: null, error: null }),
  };
  return { from: () => chain };
}
