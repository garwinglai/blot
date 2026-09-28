import { describe, it, expect } from "vitest";
import { runAdaptiveStrategist } from "../runAdaptiveStrategist";
import { buildSalesPlan } from "@/lib/ads/plan/buildSalesPlan";

// Same fixture as the golden SALES net (buildSalesPlan.golden.test.js).
const SALES_INPUT = {
  brand_name: "Acme Candles",
  product_focus: { product_id: "gid://shopify/Product/789", name: "Blackthorn Candle", price_cents: 4500, margin_percent: 55 },
  geo: { type: "nationwide", countries: ["US"] },
  budget: { period: "daily", daily_budget_cents: 50000 },
  schedule: { start_date: "2026-04-25", end_date: "2026-05-09", duration_days: 14 },
  pixel_id: "123456789",
  customer_list_audiences: {
    past_customers_audience_id: "6000001", value_based_audience_id: "6000002",
    lookalike_audience_id: "6000003", lookalike_source: "value_based",
    lookalike_countries: ["US"], list_name: "Acme Customers",
  },
  cohort: { size: 1450, repeat_rate: 0.34, avg_ltv_cents: 8200, match_count: null },
};

const ECONOMICS = { valuePerConversionCents: 4500, marginPercent: 55 };

const SALES_CHOICE = {
  objective: "OUTCOME_SALES",
  conversion_event: "PURCHASE",
  structure_approach: "prospecting_plus_retention",
  bet: "Win cold prospecting on comfort; retain past buyers.",
  angle_directions: [{ name: "Comfort", hypothesis: "All-day comfort for commuters." }],
  restraint_reasons: [],
};

describe("runAdaptiveStrategist", () => {
  it("routes a SALES choice to buildSalesPlan with the LLM's event/structure fed through", async () => {
    const result = await runAdaptiveStrategist({
      builderInput: SALES_INPUT,
      contextSnapshot: { business: { aov_cents: 4500, margin_pct: 55, products: [{ id: "p1" }] } },
      economics: ECONOMICS,
      generateChoice: async () => SALES_CHOICE,
    });
    expect(result.ok).toBe(true);
    // The clean model: the LLM's qualitative choice (event + structure) is fed
    // into the deterministic builder. The structure must match the builder
    // called with that same enriched input — proving the choice→builder seam
    // carries the strategist's decision through, while numbers stay computed.
    expect(result.structure).toEqual(
      buildSalesPlan({
        ...SALES_INPUT,
        optimization_event: SALES_CHOICE.conversion_event,
        structure_approach: SALES_CHOICE.structure_approach,
      }),
    );
    // The LLM's qualitative choice is carried through (no numbers in it).
    expect(result.choice.bet).toBe(SALES_CHOICE.bet);
    expect(result.grounding.numbers.targetCpaCents).toBe(1732);
  });

  it("carries the cost-per-sale posture into target CPA (scale_volume pays more than protect_margin)", async () => {
    const run = (posture) =>
      runAdaptiveStrategist({
        builderInput: SALES_INPUT,
        contextSnapshot: { business: { aov_cents: 4500, margin_pct: 55, products: [{ id: "p1" }] } },
        economics: ECONOMICS,
        generateChoice: async () => ({ ...SALES_CHOICE, cpa_target_posture: posture }),
      });
    const [aggressive, balanced, protective] = await Promise.all([
      run("scale_volume"), run("balanced"), run("protect_margin"),
    ]);
    const t = (r) => r.structure.economics.target_cpa_cents;
    expect(t(aggressive)).toBeGreaterThan(t(balanced));
    expect(t(balanced)).toBeGreaterThan(t(protective));
    // balanced is byte-identical to the golden default (0.30).
    expect(t(balanced)).toBe(1732);
  });

  it("feeds the LLM grounded inputs (manifest, legal menu, precomputed numbers)", async () => {
    let seen;
    await runAdaptiveStrategist({
      builderInput: SALES_INPUT,
      contextSnapshot: { business: { aov_cents: 4500, margin_pct: 55, products: [{ id: "p1" }] }, meta: { pixel_id: "px" } },
      economics: ECONOMICS,
      generateChoice: async (ctx) => { seen = ctx; return SALES_CHOICE; },
    });
    expect(seen.menu.objectives).toContain("OUTCOME_SALES");
    expect(seen.numbers.targetCpaCents).toBe(1732);
    expect(seen.manifest.product_economics).toBe("present");
    expect(seen.manifest.pixel).toBe("present");
  });

  it("grounds a conversion objective's expected cost and carries it in grounding.expected_outcome", async () => {
    const projectExpectedCost = async () => ({
      cents: 800, confidence: "high", source: "2 past campaigns for Ellie Pad",
      rationale: "own history beats the category guess", weighted_toward: "own_history",
    });
    const result = await runAdaptiveStrategist({
      builderInput: SALES_INPUT,
      contextSnapshot: { business: { aov_cents: 4500, margin_pct: 55, industry: "beauty", products: [{ id: "p1" }] } },
      economics: ECONOMICS,
      generateChoice: async () => SALES_CHOICE,
      projectExpectedCost,
    });
    expect(result.ok).toBe(true);
    expect(result.grounding.expected_outcome).toMatchObject({ cents: 800, weighted_toward: "own_history" });
    // The builder sizes on that expected cost, not on the margin-derived target: it is what the
    // budget buys, so the learning floor and ad counts follow it.
    expect(result.structure).toEqual(
      buildSalesPlan({ ...SALES_INPUT, optimization_event: "PURCHASE", structure_approach: SALES_CHOICE.structure_approach, expected_cost_per_result_cents: 800 }),
    );
    expect(result.structure.audit.entries.find((e) => e.key === "sizing_cost_cents").output).toBe(800);
  });

  it("leaves grounding.expected_outcome null when the projection declines (no history/research)", async () => {
    const result = await runAdaptiveStrategist({
      builderInput: SALES_INPUT,
      contextSnapshot: { business: { aov_cents: 4500, margin_pct: 55, products: [{ id: "p1" }] } },
      economics: ECONOMICS,
      generateChoice: async () => SALES_CHOICE,
      projectExpectedCost: async () => null,
    });
    expect(result.ok).toBe(true);
    expect(result.grounding.expected_outcome).toBeNull();
  });

  it("rejects a numeric-leaking choice via the schema (A3) → ok:false, no throw", async () => {
    const result = await runAdaptiveStrategist({
      builderInput: SALES_INPUT,
      contextSnapshot: {},
      economics: ECONOMICS,
      generateChoice: async () => ({ ...SALES_CHOICE, budget_cents: 50000 }),
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/invalid_choice/);
  });

  it("rejects an illegal objective+event pair (A6) → ok:false", async () => {
    const result = await runAdaptiveStrategist({
      builderInput: SALES_INPUT,
      contextSnapshot: {},
      economics: ECONOMICS,
      generateChoice: async () => ({ ...SALES_CHOICE, objective: "OUTCOME_LEADS", conversion_event: "PURCHASE" }),
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/not valid/i);
  });

  it("returns ok:false (no throw) when generateChoice yields null (LLM failure)", async () => {
    const result = await runAdaptiveStrategist({
      builderInput: SALES_INPUT,
      contextSnapshot: {},
      economics: ECONOMICS,
      generateChoice: async () => null,
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/invalid_choice/);
  });
});
