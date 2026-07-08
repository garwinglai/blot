import { describe, it, expect, vi } from "vitest";
import { groundUpperFunnelResultCost } from "../groundUpperFunnelCost";

const CTX = { business: { industry: "skincare" } };
const INPUT = {
  product_focus: { aov_cents: 5900, price_cents: 5900, margin_percent: 55 },
  budget: { daily_budget_cents: 5000 },
};

// A cited estimate: CPM $12.00 (1200¢), CTR 1.2%. Clicks/1000 impr = 10×1.2 = 12.
// Cost per click = 1200 / 12 = 100¢ = $1.00.
const estOk = () =>
  Promise.resolve({
    declined: false,
    cpm_cents: { low: 1000, mid: 1200, high: 1500, confidence: "moderate", sources: [{ name: "WordStream", year: 2025 }] },
    ctr_pct: { low: 0.9, mid: 1.2, high: 1.6, confidence: "high", sources: [{ name: "Meta Benchmarks", year: 2025 }] },
    cvr_pct: null,
  });

describe("groundUpperFunnelResultCost", () => {
  it("grounds traffic cost-per-click from cited CPM + CTR", async () => {
    const r = await groundUpperFunnelResultCost({ objective: "OUTCOME_TRAFFIC", contextSnapshot: CTX, builderInput: INPUT, estimator: estOk });
    expect(r.cents).toBe(100); // 1200 / (10 × 1.2)
    expect(r.confidence).toBe("moderate"); // the WEAKER of moderate (cpm) + high (ctr)
    expect(r.source).toContain("WordStream (2025)");
    expect(r.source).toContain("Meta Benchmarks (2025)");
  });

  it("does NOT invent a cost for awareness or engagement (no clean benchmark)", async () => {
    const spy = vi.fn(estOk);
    expect(await groundUpperFunnelResultCost({ objective: "OUTCOME_AWARENESS", contextSnapshot: CTX, builderInput: INPUT, estimator: spy })).toBeNull();
    expect(await groundUpperFunnelResultCost({ objective: "OUTCOME_ENGAGEMENT", contextSnapshot: CTX, builderInput: INPUT, estimator: spy })).toBeNull();
    expect(spy).not.toHaveBeenCalled(); // bails before the estimator — never fabricates
  });

  it("returns null for conversion objectives (they own their own CPA)", async () => {
    expect(await groundUpperFunnelResultCost({ objective: "OUTCOME_SALES", contextSnapshot: CTX, builderInput: INPUT, estimator: estOk })).toBeNull();
    expect(await groundUpperFunnelResultCost({ objective: "OUTCOME_LEADS", contextSnapshot: CTX, builderInput: INPUT, estimator: estOk })).toBeNull();
  });

  it("returns null when there's no industry to reason from", async () => {
    const r = await groundUpperFunnelResultCost({ objective: "OUTCOME_TRAFFIC", contextSnapshot: { business: {} }, builderInput: INPUT, estimator: estOk });
    expect(r).toBeNull();
  });

  it("returns null (honest baseline-TBD) when the estimator declines or lacks metrics", async () => {
    const declined = () => Promise.resolve({ declined: true, cpm_cents: null, ctr_pct: null });
    const partial = () => Promise.resolve({ declined: false, cpm_cents: { mid: 1200, confidence: "low", sources: [] }, ctr_pct: null });
    expect(await groundUpperFunnelResultCost({ objective: "OUTCOME_TRAFFIC", contextSnapshot: CTX, builderInput: INPUT, estimator: declined })).toBeNull();
    expect(await groundUpperFunnelResultCost({ objective: "OUTCOME_TRAFFIC", contextSnapshot: CTX, builderInput: INPUT, estimator: partial })).toBeNull();
  });

  it("never throws — a broken estimator degrades to null, build proceeds", async () => {
    const boom = () => Promise.reject(new Error("model down"));
    const r = await groundUpperFunnelResultCost({ objective: "OUTCOME_TRAFFIC", contextSnapshot: CTX, builderInput: INPUT, estimator: boom });
    expect(r).toBeNull();
  });
});
