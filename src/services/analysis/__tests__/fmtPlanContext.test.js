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

  describe("the offer (the deal)", () => {
    it("renders the deal and what it trims from margin, flagging it as a lever", () => {
      const s = fmtPlanContext({
        objective: "OUTCOME_SALES",
        budget: "$110/day",
        offer: {
          type: "discount_percent",
          description: "20% off your first order",
          new_customer_only: true,
          base_margin_pct: 55,
          effective_margin_pct: 35,
          aov_delta_pct: null,
        },
      });
      expect(s).toContain("Offer: 20% off your first order (new customers only)");
      expect(s).toContain("trims margin 55% to 35%");
      expect(s).toContain("whether the deal, not the creative, is the constraint");
    });

    it("omits the margin note for a messaging-only offer with no economic impact", () => {
      const s = fmtPlanContext({
        objective: "OUTCOME_SALES",
        budget: "$110/day",
        offer: { type: "lead_magnet", description: "Free sizing guide" },
      });
      expect(s).toContain("Offer: Free sizing guide");
      expect(s).not.toContain("trims margin");
    });

    it("shows no offer line when the campaign ran at full price", () => {
      const s = fmtPlanContext({ objective: "OUTCOME_SALES", budget: "$110/day" });
      expect(s).not.toContain("Offer:");
    });
  });

  describe("the living plan (P7 continuity thread)", () => {
    it("renders the thesis, prior decisions, and the watch-fors to check", () => {
      const s = fmtPlanContext({
        objective: "OUTCOME_SALES",
        budget: "$110/day",
        living_state: {
          thesis_status: "at_risk",
          phase: "reading",
          decided: [{ decision: "Killed the eco angle — 0 sales in 4 days" }],
          watching_for: [{ watch: "CPA above the $50 break-even 2 more days", decision: "kill it" }],
        },
      });
      expect(s).toContain("thesis at_risk, phase reading");
      expect(s).toContain("Already decided: Killed the eco angle");
      expect(s).toContain("Watching for (did it happen?): CPA above the $50 break-even 2 more days → kill it");
    });

    it("shows no living-plan lines on a first analysis (no thread yet)", () => {
      const s = fmtPlanContext({ objective: "OUTCOME_SALES", budget: "$110/day" });
      expect(s).not.toContain("Where the plan stands");
      expect(s).not.toContain("Watching for");
    });
  });
});
