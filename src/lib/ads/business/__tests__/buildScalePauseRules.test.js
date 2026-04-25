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
        objective: "OUTCOME_LEADS",
      });
      expect(scaling_rules[0].cost_label).toBe("CPL");
      expect(pausing_rules[0].cost_label).toBe("CPL");
    });

    it("TRAFFIC → CPC", () => {
      const { scaling_rules, pausing_rules } = buildScalePauseRules({
        targetCpaCents: 200,
        objective: "OUTCOME_TRAFFIC",
      });
      expect(scaling_rules[0].cost_label).toBe("CPC");
      expect(pausing_rules[0].cost_label).toBe("CPC");
    });

    it("normalizes short-form objective (no OUTCOME_ prefix)", () => {
      const { scaling_rules } = buildScalePauseRules({
        targetCpaCents: 3600,
        objective: "LEADS",
      });
      expect(scaling_rules[0].cost_label).toBe("CPL");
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
      const leads = buildScalePauseRules({ targetCpaCents: 3600, objective: "OUTCOME_LEADS" });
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
