import { describe, it, expect, vi } from "vitest";
import { projectConversionExpectedCost } from "../projectConversionExpectedCost";

const CTX = { business: { industry: "beauty" } };
const BUILDER = { product_focus: { product_type: "physical_product", price_cents: 4500, margin_percent: 55, name: "Ellie Pad" } };

// A funnelEstimator stub that returns projectable CPM/CTR/CVR.
const estimatorOk = vi.fn(async () => ({
  cpm_cents: { low: 1000, mid: 1500, high: 2000, confidence: "moderate", sources: [{ name: "Src", year: 2024 }] },
  ctr_pct: { low: 1, mid: 1.2, high: 1.5, confidence: "moderate", sources: [{ name: "Src" }] },
  cvr_pct: { low: 2, mid: 2.5, high: 3, confidence: "moderate", sources: [{ name: "Src", year: 2024 }] },
}));

describe("projectConversionExpectedCost", () => {
  it("returns null for upper-funnel objectives (they ground via the click-cost path)", async () => {
    const project = vi.fn();
    const out = await projectConversionExpectedCost({
      objective: "OUTCOME_TRAFFIC", contextSnapshot: CTX, builderInput: BUILDER, estimator: estimatorOk, project,
    });
    expect(out).toBeNull();
    expect(project).not.toHaveBeenCalled();
  });

  it("feeds the LEAD result-noun + a research band into the projection", async () => {
    const project = vi.fn(async () => ({ cents: 800, confidence: "high", source: "s", rationale: "r", weighted_toward: "own_history" }));
    const out = await projectConversionExpectedCost({
      objective: "OUTCOME_LEADS", contextSnapshot: CTX, builderInput: BUILDER, estimator: estimatorOk, project,
    });
    expect(estimatorOk).toHaveBeenCalled();
    const arg = project.mock.calls[0][0];
    expect(arg.resultNoun).toBe("lead");
    expect(arg.research).not.toBeNull();
    expect(arg.research.mid).toBeGreaterThan(0);
    expect(out.cents).toBe(800);
  });

  it("still projects (history-only) when there's no industry to research against", async () => {
    const project = vi.fn(async () => ({ cents: 775, confidence: "moderate", source: "hist", rationale: "r", weighted_toward: "own_history" }));
    const estimator = vi.fn(estimatorOk);
    const out = await projectConversionExpectedCost({
      objective: "OUTCOME_SALES", contextSnapshot: { business: {} }, builderInput: BUILDER, estimator, project,
    });
    expect(estimator).not.toHaveBeenCalled(); // no industry → no research call
    expect(project.mock.calls[0][0].research).toBeNull();
    expect(project.mock.calls[0][0].resultNoun).toBe("sale");
    expect(out.cents).toBe(775);
  });

  it("survives an estimator that throws (research → null, still projects)", async () => {
    const project = vi.fn(async () => ({ cents: 775, confidence: "low", source: "h", rationale: "r", weighted_toward: "own_history" }));
    const estimatorBoom = vi.fn(async () => { throw new Error("estimator down"); });
    const out = await projectConversionExpectedCost({
      objective: "OUTCOME_LEADS", contextSnapshot: CTX, builderInput: BUILDER, estimator: estimatorBoom, project,
    });
    expect(project.mock.calls[0][0].research).toBeNull();
    expect(out.cents).toBe(775);
  });
});
