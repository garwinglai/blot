import { describe, it, expect } from "vitest";
import { fmtPlanContext } from "../buildCampaignContext";
import { buildPlanSummary } from "../onDemand/planSummary";
import { syntheticRawPlan } from "../onDemand/__fixtures__/syntheticCampaign";

describe("fmtPlanContext", () => {
  it("returns empty string for no plan", () => {
    expect(fmtPlanContext(null)).toBe("");
    expect(fmtPlanContext(undefined)).toBe("");
  });

  // A campaign built outside Blot has a plan only as Blot's memory: it must not read as Blot-built.
  it("says a campaign built outside Blot has no strategy on record, and keeps the thread", () => {
    const s = fmtPlanContext({
      built_outside_blot: true,
      living_state: { thesis_status: "holding", decided: [], watching_for: [{ watch: "cost per sale under $40", decision: "raise the budget" }] },
    });
    expect(s).toContain("built outside Blot");
    expect(s).not.toContain("Blot-built");
    expect(s).toContain("Watching for (did it happen?): cost per sale under $40 → raise the budget");
  });

  it("shows the goal the owner set on a campaign built outside Blot", () => {
    const s = fmtPlanContext({ built_outside_blot: true, goal: { cost_per_result_cents: 3800, basis: "blot_suggestion_accepted" }, living_state: null });
    expect(s).toContain("Goal: $38.00 per result, set by the owner from Blot's suggestion");
    expect(s).not.toContain("none recorded");
  });

  it("leads with the goal and the expected cost, and keeps break-even as a side check", () => {
    const s = fmtPlanContext({
      objective: "OUTCOME_LEADS",
      goal_cost_per_result_cents: 5000, goal_cost_basis: "past_campaigns",
      expected_cost_per_result_cents: 7000, expected_basis: "category_estimate",
      side_check: { break_even_per_result_cents: 2212 },
    });
    expect(s).toContain("[CAMPAIGN PLAN");
    expect(s).toContain("Goal: $50.00 per result, from past campaigns | Expected: $70.00, from category estimate");
    expect(s).toContain("Break-even per result: $22.12 (the profit line, a side check)");
    expect(s).not.toContain("Target");
  });

  it("prints a sales goal's return on ad spend, and cents on a cheap result", () => {
    const s = fmtPlanContext({ objective: "OUTCOME_SALES", goal_cost_per_result_cents: 45, goal_roas: 1.33 });
    expect(s).toContain("Goal: $0.45 per result (1.33x return on ad spend)");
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

  it("says there is no goal, rather than borrowing one, when none was recorded", () => {
    const s = fmtPlanContext({ objective: "OUTCOME_LEADS", break_even_cpa_cents: 4000, target_cpa_cents: 2500 });
    expect(s).toContain("Objective: OUTCOME_LEADS");
    expect(s).toContain("Goal: none recorded");
    expect(s).not.toContain("$40");
    expect(s).not.toContain("$25");
    // No product/angle/audience/risks lines when absent.
    expect(s).not.toContain("Product:");
    expect(s).not.toContain("Flagged at launch");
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
