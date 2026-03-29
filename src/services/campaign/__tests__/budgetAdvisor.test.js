import { describe, it, expect } from "vitest";
import { evaluateBudget } from "../budgetAdvisor";

const healthyCampaign = {
  campaign: { id: "c1", daily_budget_cents: 10000 },
  healthScore: { compositeHealth: "healthy" },
  metrics: { roas: 3.0, days_running: 10 },
  profileData: { breakEvenROAS: 1.5 },
};

describe("evaluateBudget", () => {
  it("recommends increase for healthy campaign above ROAS threshold", () => {
    const result = evaluateBudget(healthyCampaign);
    expect(result.shouldIncrease).toBe(true);
    expect(result.shouldReduce).toBe(false);
    expect(result.newBudgetCents).toBe(11500); // 15% increase
  });

  it("does not recommend increase before 7 days of data", () => {
    const result = evaluateBudget({
      ...healthyCampaign,
      metrics: { ...healthyCampaign.metrics, days_running: 3 },
    });
    expect(result.shouldIncrease).toBe(false);
    expect(result.reasoning).toContain("7+");
  });

  it("does not recommend increase for unhealthy campaign", () => {
    const result = evaluateBudget({
      ...healthyCampaign,
      healthScore: { compositeHealth: "warning" },
    });
    expect(result.shouldIncrease).toBe(false);
    expect(result.reasoning).toContain("warning");
  });

  it("does not recommend increase when ROAS below threshold", () => {
    const result = evaluateBudget({
      ...healthyCampaign,
      metrics: { ...healthyCampaign.metrics, roas: 1.8 }, // Below 1.5 * 1.5 = 2.25
    });
    expect(result.shouldIncrease).toBe(false);
    expect(result.reasoning).toContain("ROAS");
  });

  it("does not recommend increase too soon after last increase", () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const result = evaluateBudget({
      ...healthyCampaign,
      lastIncreaseDate: yesterday.toISOString(),
    });
    expect(result.shouldIncrease).toBe(false);
    expect(result.reasoning).toContain("Too soon");
  });

  it("allows increase after 3+ days since last increase", () => {
    const fourDaysAgo = new Date();
    fourDaysAgo.setDate(fourDaysAgo.getDate() - 4);
    const result = evaluateBudget({
      ...healthyCampaign,
      lastIncreaseDate: fourDaysAgo.toISOString(),
    });
    expect(result.shouldIncrease).toBe(true);
  });

  it("recommends reduce when CPA spiked after increase", () => {
    const result = evaluateBudget({
      ...healthyCampaign,
      lastIncreaseDate: new Date().toISOString(),
      metrics: {
        ...healthyCampaign.metrics,
        cpa_cents: 1200,
        previous_cpa_cents: 1000, // 20% spike > 15% threshold
        previous_budget_cents: 8700,
      },
    });
    expect(result.shouldReduce).toBe(true);
    expect(result.shouldIncrease).toBe(false);
    expect(result.newBudgetCents).toBe(8700);
  });

  it("does not reduce when CPA increase is small", () => {
    const result = evaluateBudget({
      ...healthyCampaign,
      lastIncreaseDate: new Date().toISOString(),
      metrics: {
        ...healthyCampaign.metrics,
        cpa_cents: 1050,
        previous_cpa_cents: 1000, // 5% increase < 15% threshold
      },
    });
    expect(result.shouldReduce).toBe(false);
  });

  it("handles missing budget gracefully", () => {
    const result = evaluateBudget({
      campaign: { id: "c1" },
      healthScore: { compositeHealth: "healthy" },
      metrics: {},
    });
    expect(result.shouldIncrease).toBe(false);
    expect(result.reasoning).toContain("No budget");
  });
});
