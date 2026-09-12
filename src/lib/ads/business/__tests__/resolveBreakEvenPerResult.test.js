import { describe, it, expect } from "vitest";
import { resolveBreakEvenPerResult } from "../resolveBreakEvenPerResult";
import { buildScalePauseRules } from "../buildScalePauseRules";

describe("resolveBreakEvenPerResult", () => {
  it("prefers the hypothesis over a local recompute", () => {
    const cents = resolveBreakEvenPerResult({
      hypothesisCents: 1106,
      resultValue: { cents: 5900 },
      marginPercent: 75,
    });
    // 5900 × 75% would be 4425 — the per-SALE number. The hypothesis wins.
    expect(cents).toBe(1106);
  });

  /**
   * The live regression, stated as a test. On a LEADS plan where the owner never
   * gave a close rate, valuePerResult (without benchmarkCloseRatePct) returns null,
   * so the old inline recompute produced null and the rules refused to emit — while
   * the hypothesis in the same plan_data carried 1106.
   */
  it("resolves from the hypothesis when the local recompute has nothing", () => {
    const cents = resolveBreakEvenPerResult({
      hypothesisCents: 1106,
      resultValue: { cents: null },
      marginPercent: 75,
    });
    expect(cents).toBe(1106);
  });

  it("falls back to the local recompute when there is no hypothesis", () => {
    const cents = resolveBreakEvenPerResult({
      hypothesisCents: null,
      resultValue: { cents: 5900 },
      marginPercent: 75,
    });
    expect(cents).toBe(4425);
  });

  it("returns null when neither source resolves, so the rules can refuse", () => {
    expect(resolveBreakEvenPerResult({ hypothesisCents: null, resultValue: { cents: null }, marginPercent: 75 })).toBeNull();
    expect(resolveBreakEvenPerResult({ hypothesisCents: null, resultValue: { cents: 5900 }, marginPercent: 0 })).toBeNull();
    expect(resolveBreakEvenPerResult({})).toBeNull();
  });

  it("ignores a non-positive or non-finite hypothesis value", () => {
    expect(resolveBreakEvenPerResult({ hypothesisCents: 0, resultValue: { cents: 5900 }, marginPercent: 75 })).toBe(4425);
    expect(resolveBreakEvenPerResult({ hypothesisCents: -5, resultValue: { cents: 5900 }, marginPercent: 75 })).toBe(4425);
    expect(resolveBreakEvenPerResult({ hypothesisCents: NaN, resultValue: { cents: 5900 }, marginPercent: 75 })).toBe(4425);
  });
});

/**
 * The contract test that matters: feed the resolver's real output to the real rule
 * builder and assert the rules actually emit. Asserting the resolver alone would
 * have stayed green through the original bug, because the resolver was never the
 * broken half — the wiring between the two was.
 */
describe("the resolved break-even reaches the scale/pause rules", () => {
  const LEADS_PLAN = {
    // Both numbers live in plan 6dfaf726 today.
    hypothesisCents: 1106,
    perSaleCents: 4425,
  };

  it("emits leads rules anchored on the per-lead break-even, not the per-sale one", () => {
    const breakEvenPerResultCents = resolveBreakEvenPerResult({
      hypothesisCents: LEADS_PLAN.hypothesisCents,
      resultValue: { cents: null },
      marginPercent: 75,
    });
    const rules = buildScalePauseRules({
      targetCpaCents: LEADS_PLAN.perSaleCents,
      breakEvenPerResultCents,
      expectedCpaCents: null,
      objective: "OUTCOME_LEADS",
    });

    expect(rules.rules_unavailable_reason).toBeUndefined();
    expect(rules.scaling_rules).toHaveLength(1);
    expect(rules.pausing_rules).toHaveLength(1);
    // Anchored on $11.06, not $44.25 — the whole point.
    expect(rules.scaling_rules[0].anchor_cents).toBe(1106);
    expect(rules.pausing_rules[0].anchor_cents).toBe(1106);
    expect(rules.scaling_rules[0].cost_label).toBe("CPL");
  });

  it("still refuses when nothing resolves", () => {
    const rules = buildScalePauseRules({
      targetCpaCents: LEADS_PLAN.perSaleCents,
      breakEvenPerResultCents: resolveBreakEvenPerResult({}),
      expectedCpaCents: null,
      objective: "OUTCOME_LEADS",
    });
    expect(rules.rules_unavailable_reason).toBe("no_per_result_break_even");
    expect(rules.scaling_rules).toEqual([]);
  });
});
