import { describe, it, expect } from "vitest";
import { applyProductLearnings } from "../applyProductLearnings";

function mkRow({
  cpa = 2500,
  conversions = 20,
  learning_status = "SUCCESS",
  assessment = "complete",
  winning_angles = ["benefit"],
  losing_angles = [],
  variance = {},
  audience_insights = null,
} = {}) {
  return {
    blot_assessment: assessment,
    winning_angles,
    losing_angles,
    variance,
    audience_insights,
    actual_metrics: {
      cpa_cents: cpa,
      conversions,
      learning_status,
    },
  };
}

describe("applyProductLearnings", () => {
  describe("no input", () => {
    it("returns null everything for empty array", () => {
      const r = applyProductLearnings([], { projectedCpaCents: 5000 });
      expect(r.expectedCpaCents).toBeNull();
      expect(r.expectedCpaConfidence).toBeNull();
      expect(r.suggestedAngle).toBeNull();
      expect(r.audiencePriorities).toEqual([]);
      expect(r.learningSummary).toBeNull();
    });

    it("returns null everything when pastLearnings is null", () => {
      const r = applyProductLearnings(null, { projectedCpaCents: 5000 });
      expect(r.expectedCpaCents).toBeNull();
    });
  });

  describe("expected CPA blend", () => {
    it("blends 2 SUCCESS rows toward past (enough events)", () => {
      const rows = [
        mkRow({ cpa: 2000, conversions: 60, learning_status: "SUCCESS" }),
        mkRow({ cpa: 2400, conversions: 40, learning_status: "SUCCESS" }),
      ];
      const r = applyProductLearnings(rows, { projectedCpaCents: 5000 });
      // weighted past CPA = (2000*60 + 2400*40) / 100 = 2160
      // totalEvents = 100, pastWeight = 100/150 = 0.667
      // expected = 2160*0.667 + 5000*0.333 = 1441 + 1665 = ~3106
      expect(r.expectedCpaCents).toBeGreaterThan(2700);
      expect(r.expectedCpaCents).toBeLessThan(3500);
      expect(r.expectedCpaConfidence).toBe("high");
    });

    it("LEARNING_LIMITED rows get downweighted (0.25x)", () => {
      const rowsSuccess = [mkRow({ cpa: 2000, conversions: 40, learning_status: "SUCCESS" })];
      const rowsLimited = [mkRow({ cpa: 2000, conversions: 40, learning_status: "LEARNING_LIMITED" })];
      const rSuccess = applyProductLearnings(rowsSuccess, { projectedCpaCents: 5000 });
      const rLimited = applyProductLearnings(rowsLimited, { projectedCpaCents: 5000 });
      // Limited past CPA pulls less weight → expected closer to break-even
      expect(rLimited.expectedCpaCents).toBeGreaterThan(rSuccess.expectedCpaCents);
    });

    it("decisive losers (CPA variance > 50%) are excluded from blend", () => {
      const rowsWithLoser = [
        mkRow({ cpa: 2000, conversions: 50, variance: { cpa_pct: 10 } }),
        mkRow({ cpa: 9000, conversions: 10, variance: { cpa_pct: 80 } }), // decisive loser
      ];
      const rowsWithoutLoser = [
        mkRow({ cpa: 2000, conversions: 50, variance: { cpa_pct: 10 } }),
      ];
      const withLoser = applyProductLearnings(rowsWithLoser, { projectedCpaCents: 5000 });
      const withoutLoser = applyProductLearnings(rowsWithoutLoser, { projectedCpaCents: 5000 });
      expect(withLoser.expectedCpaCents).toBe(withoutLoser.expectedCpaCents);
      expect(withLoser.learningSummary.decisive_loser_count).toBe(1);
    });

    it("all-early-stop rows blend at 0.25x (low confidence)", () => {
      const rows = [
        mkRow({ cpa: 2000, conversions: 40, assessment: "complete_early_stop" }),
      ];
      const r = applyProductLearnings(rows, { projectedCpaCents: 5000 });
      // effective events = 40 * 0.25 = 10, pastWeight = 10/60 = 0.167
      // expected mostly break-even
      expect(r.expectedCpaCents).toBeGreaterThan(4000);
      expect(r.expectedCpaConfidence).toBe("low");
    });

    it("returns raw historical average when no prior (projected or break-even) provided", () => {
      // When we have history but no forecast to blend against, the weighted
      // historical average is our best estimate. Confidence forced low.
      const rows = [mkRow({ cpa: 2000, conversions: 40 })];
      const r = applyProductLearnings(rows, {});
      expect(r.expectedCpaCents).toBe(2000);
      expect(r.expectedCpaConfidence).toBe("low");
    });

    it("falls back to breakEvenCpaCents when projectedCpaCents is missing (backward compat)", () => {
      const rows = [mkRow({ cpa: 2000, conversions: 60, learning_status: "SUCCESS" })];
      const r = applyProductLearnings(rows, { breakEvenCpaCents: 5000 });
      // Uses break-even as fallback prior → blend somewhere between 2000 and 5000
      expect(r.expectedCpaCents).toBeGreaterThan(2000);
      expect(r.expectedCpaCents).toBeLessThan(5000);
    });

    it("prefers projectedCpaCents over breakEvenCpaCents when both supplied", () => {
      const rows = [mkRow({ cpa: 2000, conversions: 60, learning_status: "SUCCESS" })];
      const withBoth = applyProductLearnings(rows, { projectedCpaCents: 3000, breakEvenCpaCents: 8000 });
      const projectedOnly = applyProductLearnings(rows, { projectedCpaCents: 3000 });
      expect(withBoth.expectedCpaCents).toBe(projectedOnly.expectedCpaCents);
    });

    it("past_weight < 0.3 forces low confidence even with SUCCESS rows", () => {
      // 8 events × SUCCESS (1.0) = 8 weighted. pastWeight = 8/58 ≈ 0.138 < 0.3 → low
      const rows = [mkRow({ cpa: 2000, conversions: 8, learning_status: "SUCCESS" })];
      const r = applyProductLearnings(rows, { projectedCpaCents: 5000 });
      expect(r.expectedCpaConfidence).toBe("low");
    });

    it("returns null expected when all rows lack cpa_cents", () => {
      const rows = [mkRow({ cpa: 0, conversions: 0 })];
      const r = applyProductLearnings(rows, { projectedCpaCents: 5000 });
      expect(r.expectedCpaCents).toBeNull();
    });
  });

  describe("suggested angle", () => {
    it("picks angle from the lowest-CPA non-loser campaign", () => {
      const rows = [
        mkRow({ cpa: 3000, winning_angles: ["benefit"] }),
        mkRow({ cpa: 2000, winning_angles: ["social_proof"] }),
      ];
      const r = applyProductLearnings(rows, { projectedCpaCents: 5000 });
      expect(r.suggestedAngle).toBe("social_proof");
      expect(r.suggestedAngleRationale).toMatch(/\$20/);
    });

    it("excludes the angle from the most-recent decisive loser", () => {
      const rows = [
        mkRow({ cpa: 9000, winning_angles: ["curiosity"], variance: { cpa_pct: 80 } }),
        mkRow({ cpa: 2500, winning_angles: ["curiosity"] }),
        mkRow({ cpa: 3000, winning_angles: ["benefit"] }),
      ];
      const r = applyProductLearnings(rows, { projectedCpaCents: 5000 });
      // curiosity was the angle in the most-recent decisive loser → must skip
      expect(r.suggestedAngle).toBe("benefit");
    });

    it("returns null when no completed campaign has a winning angle", () => {
      const rows = [mkRow({ cpa: 2000, winning_angles: [] })];
      const r = applyProductLearnings(rows, { projectedCpaCents: 5000 });
      expect(r.suggestedAngle).toBeNull();
    });
  });

  describe("audience priorities", () => {
    it("ranks winning audience types by weighted CPA across campaigns", () => {
      const rows = [
        mkRow({
          cpa: 2500, conversions: 40,
          audience_insights: {
            winning_audiences: [
              { audience_type: "lookalike", cpa_cents: 2000, conversions: 30 },
            ],
            losing_audiences: [],
          },
        }),
        mkRow({
          cpa: 3000, conversions: 30,
          audience_insights: {
            winning_audiences: [
              { audience_type: "cold", cpa_cents: 3500, conversions: 20 },
            ],
            losing_audiences: [],
          },
        }),
      ];
      const r = applyProductLearnings(rows, { projectedCpaCents: 5000 });
      expect(r.audiencePriorities[0].audience_type).toBe("lookalike");
      expect(r.audiencePriorities[0].avg_cpa_cents).toBe(2000);
      expect(r.audiencePriorities[1].audience_type).toBe("cold");
    });

    it("excludes audience types that appeared in a decisive-loser's losing_audiences", () => {
      const rows = [
        mkRow({
          cpa: 9000, variance: { cpa_pct: 80 },
          audience_insights: {
            winning_audiences: [],
            losing_audiences: [{ audience_type: "cold", cpa_cents: 9000, conversions: 5 }],
          },
        }),
        mkRow({
          cpa: 2500, conversions: 40,
          audience_insights: {
            winning_audiences: [
              { audience_type: "cold", cpa_cents: 3500, conversions: 20 },
              { audience_type: "lookalike", cpa_cents: 2000, conversions: 30 },
            ],
            losing_audiences: [],
          },
        }),
      ];
      const r = applyProductLearnings(rows, { projectedCpaCents: 5000 });
      const types = r.audiencePriorities.map((a) => a.audience_type);
      expect(types).not.toContain("cold");
      expect(types).toContain("lookalike");
    });

    it("empty when no audience_insights populated", () => {
      const rows = [mkRow({ cpa: 2000, audience_insights: null })];
      const r = applyProductLearnings(rows, { projectedCpaCents: 5000 });
      expect(r.audiencePriorities).toEqual([]);
    });
  });

  describe("learning summary", () => {
    it("cost label branches by objective", () => {
      const rows = [mkRow({ cpa: 2000 })];
      const sales = applyProductLearnings(rows, { projectedCpaCents: 5000, objective: "OUTCOME_SALES" });
      const leads = applyProductLearnings(rows, { projectedCpaCents: 5000, objective: "OUTCOME_LEADS" });
      const traffic = applyProductLearnings(rows, { projectedCpaCents: 5000, objective: "OUTCOME_TRAFFIC" });
      expect(sales.learningSummary.cost_label).toBe("CPA");
      expect(leads.learningSummary.cost_label).toBe("CPL");
      expect(traffic.learningSummary.cost_label).toBe("CPC");
    });

    it("counts completed/early-stopped/decisive-loser correctly", () => {
      const rows = [
        mkRow({ cpa: 2000, assessment: "complete" }),
        mkRow({ cpa: 2500, assessment: "complete_early_stop" }),
        mkRow({ cpa: 9000, assessment: "complete", variance: { cpa_pct: 80 } }),
      ];
      const r = applyProductLearnings(rows, { projectedCpaCents: 5000 });
      expect(r.learningSummary.campaign_count).toBe(3);
      expect(r.learningSummary.completed_count).toBe(2);
      expect(r.learningSummary.early_stopped_count).toBe(1);
      expect(r.learningSummary.decisive_loser_count).toBe(1);
    });
  });
});
