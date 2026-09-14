import { describe, it, expect } from "vitest";
import { buildScalePauseRules, getCostLabel } from "../buildScalePauseRules";

describe("buildScalePauseRules", () => {
  describe("break-even interpolation", () => {
    it("scale rule threshold is round(target / 1.5)", () => {
      const { scaling_rules } = buildScalePauseRules({
        targetCpaCents: 3600,
        objective: "OUTCOME_SALES",
      });
      expect(scaling_rules).toHaveLength(1);
      expect(scaling_rules[0].id).toBe("scale_trigger");
      expect(scaling_rules[0].cpa_threshold_cents).toBe(2400);
      expect(scaling_rules[0].days_required).toBe(3);
      expect(scaling_rules[0].scale_pct).toBe(15);
      expect(scaling_rules[0].after_learning_exit).toBe(true);
    });

    it("pause rule threshold is target * 2", () => {
      const { pausing_rules } = buildScalePauseRules({
        targetCpaCents: 3600,
        objective: "OUTCOME_SALES",
      });
      expect(pausing_rules).toHaveLength(1);
      expect(pausing_rules[0].id).toBe("pause_break_even");
      expect(pausing_rules[0].cpa_threshold_cents).toBe(7200);
      expect(pausing_rules[0].days_required).toBe(5);
      expect(pausing_rules[0].after_learning_exit).toBe(true);
    });
  });

  describe("regression rule", () => {
    it("is omitted when expectedCpaCents is null", () => {
      const { pausing_rules } = buildScalePauseRules({
        targetCpaCents: 3600,
        expectedCpaCents: null,
        objective: "OUTCOME_SALES",
      });
      expect(pausing_rules.find((r) => r.id === "regression_alert")).toBeUndefined();
    });

    it("is omitted when expectedCpaCents is 0", () => {
      const { pausing_rules } = buildScalePauseRules({
        targetCpaCents: 3600,
        expectedCpaCents: 0,
        objective: "OUTCOME_SALES",
      });
      expect(pausing_rules.find((r) => r.id === "regression_alert")).toBeUndefined();
    });

    it("threshold is expected * 1.2 when populated", () => {
      const { pausing_rules } = buildScalePauseRules({
        targetCpaCents: 3600,
        expectedCpaCents: 2400,
        objective: "OUTCOME_SALES",
      });
      const regression = pausing_rules.find((r) => r.id === "regression_alert");
      expect(regression).toBeDefined();
      expect(regression.cpa_threshold_cents).toBe(2880);
      expect(regression.baseline_cpa_cents).toBe(2400);
      expect(regression.threshold_pct_above).toBe(20);
      expect(regression.days_required).toBe(3);
      expect(regression.after_learning_exit).toBe(false);
      expect(regression.source).toBe("expected");
    });
  });

  describe("objective-aware cost label", () => {
    it("SALES → CPA / cost per sale", () => {
      const { scaling_rules, pausing_rules } = buildScalePauseRules({
        targetCpaCents: 3600,
        objective: "OUTCOME_SALES",
      });
      expect(scaling_rules[0].cost_label).toBe("CPA");
      expect(pausing_rules[0].cost_label).toBe("CPA");
    });

    it("LEADS → CPL", () => {
      const { scaling_rules, pausing_rules } = buildScalePauseRules({
        targetCpaCents: 3600,
        breakEvenPerResultCents: 900,
        objective: "OUTCOME_LEADS",
      });
      expect(scaling_rules[0].cost_label).toBe("CPL");
      expect(pausing_rules[0].cost_label).toBe("CPL");
    });

    it("TRAFFIC has no revenue model, so it gets no rules at all", () => {
      // ⚠️ A click is not a conversion and pricing one against a sale break-even grades
      // reach against a purchase bar. In production upper-funnel never even reaches
      // here — proposePlanDocument leaves targetCpaCents null for it — so this asserts
      // the honest outcome rather than a CPC threshold with nothing behind it.
      const result = buildScalePauseRules({
        targetCpaCents: 200,
        objective: "OUTCOME_TRAFFIC",
      });
      expect(result.scaling_rules).toEqual([]);
      expect(result.pausing_rules).toEqual([]);
      expect(result.rules_unavailable_reason).toBe("no_per_result_break_even");
      // The LABEL is still objective-aware; it is the THRESHOLD that has no basis.
      expect(getCostLabel("OUTCOME_TRAFFIC")).toBe("CPC");
    });

    it("normalizes short-form objective (no OUTCOME_ prefix)", () => {
      const { scaling_rules } = buildScalePauseRules({
        targetCpaCents: 3600,
        breakEvenPerResultCents: 900,
        objective: "LEADS",
      });
      expect(scaling_rules[0].cost_label).toBe("CPL");
    });
  });

  /**
   * ⚠️ THE REGRESSION SUITE. These are the assertions that were missing on 2026-09-10,
   * when a live brief told the owner to scale a leads campaign at $29.50 per lead
   * against a real per-lead break-even of $11.06, and not to pause until $88.50.
   */
  describe("a lead is not a sale", () => {
    // The live numbers: a $59/mo product at 75% margin. Per-SALE break-even $44.25.
    // Per-LEAD break-even $11.06, because only some share of leads ever become
    // customers. Grading cost-per-lead against $44.25 is grading it against a sale.
    const PER_SALE = 4425;
    const PER_LEAD = 1106;

    it("anchors a LEADS campaign on the per-lead break-even, never the per-sale one", () => {
      const { scaling_rules, pausing_rules } = buildScalePauseRules({
        targetCpaCents: PER_SALE,
        breakEvenPerResultCents: PER_LEAD,
        objective: "OUTCOME_LEADS",
      });
      // The numbers the brief actually shipped, which must never come back.
      expect(scaling_rules[0].cpa_threshold_cents).not.toBe(2950);
      expect(pausing_rules[0].cpa_threshold_cents).not.toBe(8850);
      // What it should be: 1106 / 1.5 and 1106 * 2.
      expect(scaling_rules[0].cpa_threshold_cents).toBe(737);
      expect(pausing_rules[0].cpa_threshold_cents).toBe(2212);
    });

    it("never tells the owner to scale above break-even", () => {
      // The defining property. A scale trigger at or above break-even is an
      // instruction to spend more on a campaign that loses money per conversion.
      const { scaling_rules } = buildScalePauseRules({
        targetCpaCents: PER_SALE,
        breakEvenPerResultCents: PER_LEAD,
        objective: "OUTCOME_LEADS",
      });
      expect(scaling_rules[0].cpa_threshold_cents).toBeLessThan(PER_LEAD);
    });

    it("emits NOTHING rather than guess when nobody has said what a lead is worth", () => {
      // Fail safe. A missing rule is a brief that does not tell you what to do; a wrong
      // rule is a brief that tells you to scale a loser. Those are not equally bad.
      const result = buildScalePauseRules({
        targetCpaCents: PER_SALE,
        breakEvenPerResultCents: null,
        objective: "OUTCOME_LEADS",
      });
      expect(result.scaling_rules).toEqual([]);
      expect(result.pausing_rules).toEqual([]);
      expect(result.revert_rule).toBeUndefined();
      // Distinguishable from "we never priced the product", which is a different fix.
      expect(result.rules_unavailable_reason).toBe("no_per_result_break_even");
    });

    it("leaves SALES on the per-sale break-even, where a result IS a sale", () => {
      const { scaling_rules, pausing_rules } = buildScalePauseRules({
        targetCpaCents: PER_SALE,
        objective: "OUTCOME_SALES",
      });
      expect(scaling_rules[0].cpa_threshold_cents).toBe(2950);
      expect(pausing_rules[0].cpa_threshold_cents).toBe(8850);
    });

    it("ignores a per-result figure on SALES, so one campaign has one bar", () => {
      const withExtra = buildScalePauseRules({
        targetCpaCents: PER_SALE,
        breakEvenPerResultCents: 999,
        objective: "OUTCOME_SALES",
      });
      expect(withExtra.scaling_rules[0].cpa_threshold_cents).toBe(2950);
    });

    it("shows its work, so a wrong anchor is visible on the brief instead of implied", () => {
      // The field that would have made this bug readable without a debugger.
      const { scaling_rules, pausing_rules } = buildScalePauseRules({
        targetCpaCents: PER_SALE,
        breakEvenPerResultCents: PER_LEAD,
        objective: "OUTCOME_LEADS",
      });
      expect(scaling_rules[0].anchor_cents).toBe(PER_LEAD);
      expect(scaling_rules[0].anchor_basis).toBe("lead");
      expect(pausing_rules[0].anchor_cents).toBe(PER_LEAD);
    });
  });

  describe("AWARENESS objective", () => {
    it("returns empty rules with awareness reason", () => {
      const result = buildScalePauseRules({
        targetCpaCents: 3600,
        objective: "OUTCOME_AWARENESS",
      });
      expect(result.scaling_rules).toEqual([]);
      expect(result.pausing_rules).toEqual([]);
      expect(result.rules_unavailable_reason).toBe("awareness_objective");
    });

    it("treats short-form AWARENESS identically", () => {
      const result = buildScalePauseRules({
        targetCpaCents: 3600,
        objective: "AWARENESS",
      });
      expect(result.rules_unavailable_reason).toBe("awareness_objective");
    });
  });

  describe("revert_rule (Phase 4E)", () => {
    it("is present when scaling_rules is non-empty", () => {
      const result = buildScalePauseRules({
        targetCpaCents: 3600,
        objective: "OUTCOME_SALES",
      });
      expect(result.revert_rule).toBeDefined();
      expect(result.revert_rule.id).toBe("revert_watch");
      expect(result.revert_rule.cpa_rise_threshold_pct).toBe(15);
      expect(result.revert_rule.monitor_hours).toBe(48);
      expect(result.revert_rule.source).toBe("practitioner_consensus");
      expect(result.revert_rule.sources_cited).toEqual(["Marpipe", "Admetrics"]);
    });

    it("carries the objective-aware cost label", () => {
      const sales = buildScalePauseRules({ targetCpaCents: 3600, objective: "OUTCOME_SALES" });
      const leads = buildScalePauseRules({
        targetCpaCents: 3600, breakEvenPerResultCents: 900, objective: "OUTCOME_LEADS",
      });
      expect(sales.revert_rule.cost_label).toBe("CPA");
      expect(leads.revert_rule.cost_label).toBe("CPL");
    });

    it("is absent for AWARENESS objective", () => {
      const result = buildScalePauseRules({
        targetCpaCents: 3600,
        objective: "OUTCOME_AWARENESS",
      });
      expect(result.revert_rule).toBeUndefined();
    });

    it("is absent when target CPA is missing", () => {
      const result = buildScalePauseRules({
        targetCpaCents: null,
        objective: "OUTCOME_SALES",
      });
      expect(result.revert_rule).toBeUndefined();
    });
  });

  describe("missing inputs", () => {
    it("returns empty rules with reason when targetCpaCents is null", () => {
      const result = buildScalePauseRules({
        targetCpaCents: null,
        objective: "OUTCOME_SALES",
      });
      expect(result.scaling_rules).toEqual([]);
      expect(result.pausing_rules).toEqual([]);
      expect(result.rules_unavailable_reason).toBe("no_target_cpa");
    });

    it("returns empty rules when targetCpaCents is 0", () => {
      const result = buildScalePauseRules({
        targetCpaCents: 0,
        objective: "OUTCOME_SALES",
      });
      expect(result.rules_unavailable_reason).toBe("no_target_cpa");
    });

    it("returns empty rules when called with no args", () => {
      const result = buildScalePauseRules();
      expect(result.scaling_rules).toEqual([]);
      expect(result.pausing_rules).toEqual([]);
    });
  });
});

describe("getCostLabel", () => {
  it("handles long-form and short-form objectives", () => {
    expect(getCostLabel("OUTCOME_SALES")).toBe("CPA");
    expect(getCostLabel("SALES")).toBe("CPA");
    expect(getCostLabel("OUTCOME_LEADS")).toBe("CPL");
    expect(getCostLabel("LEADS")).toBe("CPL");
    expect(getCostLabel("OUTCOME_TRAFFIC")).toBe("CPC");
    expect(getCostLabel("TRAFFIC")).toBe("CPC");
  });

  it("defaults to CPA for null/unknown", () => {
    expect(getCostLabel(null)).toBe("CPA");
    expect(getCostLabel(undefined)).toBe("CPA");
    expect(getCostLabel("OUTCOME_UNKNOWN")).toBe("CPA");
  });
});
