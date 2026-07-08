import { describe, it, expect } from "vitest";
import { isUpperFunnelObjective } from "../objectiveMapping";

// The single gate that decides whether cost-per-sale math applies. Every layer
// (decision context, proposePlanDocument, planSummary) reads it, so it must
// agree across both objective formats and never drift.
describe("isUpperFunnelObjective", () => {
  it("is true for the upper-funnel objectives (both formats)", () => {
    for (const o of ["TRAFFIC", "AWARENESS", "ENGAGEMENT"]) {
      expect(isUpperFunnelObjective(o)).toBe(true);
      expect(isUpperFunnelObjective(`OUTCOME_${o}`)).toBe(true);
      expect(isUpperFunnelObjective(o.toLowerCase())).toBe(true);
    }
  });

  it("is false for the conversion objectives (they have a CPA bar)", () => {
    for (const o of ["SALES", "LEADS", "OUTCOME_SALES", "OUTCOME_LEADS", "APP_PROMOTION", "OUTCOME_APP_PROMOTION"]) {
      expect(isUpperFunnelObjective(o)).toBe(false);
    }
  });

  it("is false for null / empty / unknown", () => {
    expect(isUpperFunnelObjective(null)).toBe(false);
    expect(isUpperFunnelObjective(undefined)).toBe(false);
    expect(isUpperFunnelObjective("")).toBe(false);
    expect(isUpperFunnelObjective("OUTCOME_WHATEVER")).toBe(false);
  });
});
