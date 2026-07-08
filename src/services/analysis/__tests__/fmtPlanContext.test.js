import { describe, it, expect } from "vitest";
import { fmtPlanContext } from "../buildCampaignContext";
import { buildPlanSummary } from "../onDemand/planSummary";
import { syntheticRawPlan } from "../onDemand/__fixtures__/syntheticCampaign";

describe("fmtPlanContext", () => {
  it("returns empty string for no plan", () => {
    expect(fmtPlanContext(null)).toBe("");
    expect(fmtPlanContext(undefined)).toBe("");
  });

  it("frames break-even as the profit line and expected cost as a confidence-weighted estimate", () => {
    const s = fmtPlanContext(buildPlanSummary(syntheticRawPlan()));
    // The header must carry the same discipline as the analyzer steering.
    expect(s).toContain("[CAMPAIGN PLAN");
    expect(s).toContain("never grade against it");
    // Break-even is the truth bar.
    expect(s).toContain("Break-even cost per result: $32 (the profit line");
    // Expected cost carries its confidence AND provenance so chat weights it like the report did.
    expect(s).toContain("Expected: $22 (confidence: low, source: funnel_estimator_sourced)");
    expect(s).toContain("Target: $25");
  });

  it("renders the thesis and the flagged risks for the read to check against reality", () => {
    const s = fmtPlanContext(buildPlanSummary(syntheticRawPlan()));
    expect(s).toContain("Objective: OUTCOME_SALES");
    expect(s).toContain("Budget: $110/day");
    expect(s).toContain("Angle: Real results in 14 days");
    expect(s).toContain("Product: Glow Serum, $59, 55% margin");
    expect(s).toContain("Audience: cold 18-65 US");
    expect(s).toContain("Flagged at launch");
    expect(s).toContain("[warn]");
  });

  it("degrades gracefully when only sparse fields are present", () => {
    const s = fmtPlanContext({ objective: "OUTCOME_LEADS", break_even_cpa_cents: 4000 });
    expect(s).toContain("Objective: OUTCOME_LEADS");
    expect(s).toContain("Break-even cost per result: $40");
    // No product/angle/audience/risks lines when absent.
    expect(s).not.toContain("Product:");
    expect(s).not.toContain("Flagged at launch");
  });

  describe("upper-funnel objectives — cost-per-result bar, never a profit line", () => {
    it("frames it as no-sale/no-break-even and prints the grounded cost + volume (cents-precise)", () => {
      const s = fmtPlanContext({
        objective: "OUTCOME_TRAFFIC",
        budget: "$50/day",
        expected_cost_per_result_cents: 45, // a 45¢ click — must NOT round to $0
        expected_cost_per_result_confidence: "moderate",
        expected_cost_per_result_source: "WordStream (2025)",
        projected_weekly_results: 7000,
      });
      expect(s).toContain("no break-even, and no profit verdict");
      expect(s).not.toContain("the profit line"); // no phantom break-even framing
      expect(s).toContain("Expected cost per result: $0.45 (confidence: moderate, source: WordStream (2025))");
      expect(s).toContain("Projected volume: ~7,000 results/week");
    });

    it("says the baseline is unset when no cost was grounded (honest, not a missing number)", () => {
      const s = fmtPlanContext({ objective: "OUTCOME_AWARENESS", budget: "$30/day", expected_cost_per_result_cents: null });
      expect(s).toContain("not grounded at launch — this run establishes the baseline");
      expect(s).not.toContain("Break-even"); // never a sale bar on reach
    });
  });
});
