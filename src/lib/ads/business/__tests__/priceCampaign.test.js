import { describe, it, expect, vi } from "vitest";
import { priceCampaign } from "../priceCampaign";

const BLOT = { id: "p1", title: "Blot", product_type: "subscription", price_cents: 5900, margin_percent: 75 };

const funnelAt = (mid) => vi.fn(async () => ({ projected_cpa_cents: mid, range: { low: mid * 0.8, mid, high: mid * 1.2 }, confidence: "low", sources: {} }));
const passThroughHistory = vi.fn(async ({ research }) => (research ? { cents: research.mid, confidence: research.confidence, weighted_toward: "category_research" } : null));

describe("priceCampaign", () => {
  it("prices a lead at the sale value times the close rate, times margin", async () => {
    const r = await priceCampaign({
      objective: "LEADS", product: BLOT, closeRatePct: 25, dailyBudgetCents: 5000, industry: "Technology & SaaS",
      engines: { funnel: funnelAt(13200), history: passThroughHistory },
    });
    expect(r.break_even_per_sale_cents).toBe(4425);
    expect(r.break_even_per_result_cents).toBe(1106);
    expect(r.unit_economics).toBe("loss_making_at_projection");
  });

  it("says a lead has no value yet rather than grading it against a sale", async () => {
    const r = await priceCampaign({
      objective: "LEADS", product: BLOT, industry: "x", engines: { funnel: funnelAt(4000), history: passThroughHistory },
    });
    expect(r.break_even_per_result_cents).toBeNull();
    expect(r.needs_lead_value).toBe(true);
    expect(r.unit_economics).toBeNull();
  });

  it("sizes the learning floor and the budget verdict off the projection", async () => {
    const r = await priceCampaign({
      objective: "SALES", product: BLOT, dailyBudgetCents: 5000, industry: "x",
      engines: { funnel: funnelAt(13200), history: passThroughHistory },
    });
    expect(r.learning_floor_daily_cents).toBe(94500);
    expect(r.weekly_results).toBe(2.7);
    expect(r.clears_learning).toBe(false);
    expect(r.budget_verdict).toBe("inadequate");
  });

  it("uses a cost the owner reported before any estimate", async () => {
    const funnel = funnelAt(13200);
    const r = await priceCampaign({
      objective: "SALES", product: BLOT, statedCpaCents: 3000, dailyBudgetCents: 30000,
      engines: { funnel, history: passThroughHistory },
    });
    expect(r.projected).toMatchObject({ cents: 3000, source: "owner_reported" });
    expect(funnel).not.toHaveBeenCalled();
    expect(r.unit_economics).toBe("profitable_at_projection");
  });

  it("reuses the pinned projection for the same objective only", async () => {
    const pin = { objective: "SALES", projected_cpa_range_cents: { low: 8000, mid: 10000, high: 12000 }, projected_source: "category_funnel" };
    const same = await priceCampaign({ objective: "SALES", product: BLOT, pin, engines: { funnel: funnelAt(1), history: passThroughHistory } });
    expect(same.projected.cents).toBe(10000);
    const other = await priceCampaign({ objective: "LEADS", product: BLOT, pin, industry: "x", engines: { funnel: funnelAt(2500), history: passThroughHistory } });
    expect(other.projected.cents).toBe(2500);
  });

  it("nets confirmed tax out of revenue before break-even", async () => {
    const r = await priceCampaign({
      objective: "SALES", product: { ...BLOT, price_cents: 12000 }, tax: { asked: true, inclusive: true, rate_pct: 20 },
      engines: { funnel: funnelAt(1000), history: passThroughHistory },
    });
    expect(r.revenue_per_order_cents).toBe(10000);
    expect(r.break_even_per_sale_cents).toBe(7500);
  });

  it("prices a traffic campaign's landing page view from the benchmark, with no history and no profit line", async () => {
    const history = vi.fn();
    const funnel = funnelAt(80);
    const r = await priceCampaign({ objective: "TRAFFIC", product: BLOT, industry: "x", dailyBudgetCents: 5000, engines: { funnel, history } });
    expect(r).toMatchObject({ priced: true, projected: { cents: 80, range: { low: 64, mid: 80, high: 96 }, source: "category_research" }, break_even_per_result_cents: null });
    expect(funnel.mock.calls[0][0].metaObjective).toBe("OUTCOME_TRAFFIC");
    // A past conversion cost is not a cost per visit, so nothing is weighed against history.
    expect(history).not.toHaveBeenCalled();
  });

  it("prices an awareness campaign's reach from the benchmark, with no revenue model", async () => {
    const r = await priceCampaign({ objective: "AWARENESS", product: BLOT, industry: "x", engines: { funnel: funnelAt(2400), history: passThroughHistory } });
    expect(r).toMatchObject({ priced: true, projected: { cents: 2400 }, break_even_per_result_cents: null });
  });
});
