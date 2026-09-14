import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/ai/agents/strategist/funnelEstimator", () => ({
  funnelEstimator: vi.fn(async () => ({
    cpm_cents: { low: 1000, high: 2000, confidence: "moderate", sources: [] },
    ctr_pct: { mid: 1, confidence: "high", sources: [] },
    cvr_pct: { mid: 2, confidence: "moderate", sources: [] },
    reasoning: "category estimate",
    caveats: [],
    source: "cache",
  })),
}));

const persistEconomicsPin = vi.fn();
vi.mock("@/lib/ads/business/economicsPin", async (importOriginal) => ({
  ...(await importOriginal()),
  persistEconomicsPin: (...a) => persistEconomicsPin(...a),
}));

const { createConsultBudgetAssessmentTool } = await import("../consultBudgetAssessment");
const { CAMPAIGN_STRATEGY_KEY, STRATEGY_RECORD_VERSION } = await import("@/lib/ads/campaignFlow/strategy/strategyRecord");

const strategyFor = (productId) => ({
  version: STRATEGY_RECORD_VERSION, product_id: productId, current: 1, versions: [{ n: 1 }],
});

const run = (metadata) =>
  createConsultBudgetAssessmentTool({
    supabase: null, userId: "u1", conversationId: "c1", adCurrency: "USD",
    brandKit: { industry: "Technology & SaaS" },
    conversation: { metadata: { active_product_id: "p1", ...metadata } },
  }).execute({
    objective: "SALES", objective_origin: "user_stated", audience_role: "cold", country: "US",
    product_type: "subscription", price_cents: 5900, margin_percent: 75,
  }).then(JSON.parse);

beforeEach(() => persistEconomicsPin.mockReset());

describe("consult_budget_assessment economics pin", () => {
  it("pins the first product-scoped projection", async () => {
    const out = await run({});
    expect(out.funnelProjection).toMatchObject({
      recommended_daily_cents: out.daily_recommendation_cents,
      cache_source: "cache",
      inputs_used: { product_type: "subscription", audience_role: "cold", country: "US" },
    });
    expect(persistEconomicsPin).toHaveBeenCalledTimes(1);
    expect(persistEconomicsPin.mock.calls[0][0].pin).toMatchObject({
      product_id: "p1",
      objective: "SALES",
      engine: "chat",
      projected_cpa_cents: out.funnelProjection.projected_cpa_cents,
    });
  });

  it("leaves the pin to a campaign strategy recorded for this product", async () => {
    const out = await run({ [CAMPAIGN_STRATEGY_KEY]: strategyFor("p1") });
    expect(persistEconomicsPin).not.toHaveBeenCalled();
    expect(out.daily_recommendation_cents).toBeGreaterThan(0);
  });

  it("still pins when the recorded strategy is for another product", async () => {
    await run({ [CAMPAIGN_STRATEGY_KEY]: strategyFor("p2") });
    expect(persistEconomicsPin).toHaveBeenCalledTimes(1);
  });
});
