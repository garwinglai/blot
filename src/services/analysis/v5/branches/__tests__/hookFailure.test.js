import { describe, it, expect } from "vitest";
import { evaluate, branchId } from "../hookFailure";

const PLAN = { id: "plan-1", version: 1 };

const okHookState = { stage: "hook", state: "pass", severity: "ok", observed_pct: 30, expected_band: { low_pct: 25, high_pct: 35 }, confidence: "high", source: { layer: "L3" } };
const warnHookState = { stage: "hook", state: "fail", severity: "warn", observed_pct: 22, expected_band: { low_pct: 25, high_pct: 35 }, confidence: "high", source: { layer: "L3" } };
const critHookState = { stage: "hook", state: "fail", severity: "critical", observed_pct: 10, expected_band: { low_pct: 25, high_pct: 35 }, confidence: "high", source: { layer: "L3" } };
const unmeasuredHook = { stage: "hook", state: "insufficient_signal", severity: "unmeasured", observed_pct: null, expected_band: { low_pct: 25, high_pct: 35 }, confidence: "high" };

const observedAbove = (impressions = 1000, perAd = []) => ({ aggregates: { impressions }, perAd });

describe("hookFailure branch — master §10 trigger", () => {
  it("exports the locked branchId", () => {
    expect(branchId).toBe("hook_failure");
  });

  it("does NOT fire when hook severity is 'ok'", () => {
    expect(evaluate({ plan: PLAN, observed: observedAbove(), funnelStates: [okHookState] })).toBeNull();
  });

  it("FIRES when hook is 'warn' and impressions ≥ 300", () => {
    const r = evaluate({ plan: PLAN, observed: observedAbove(500), funnelStates: [warnHookState] });
    expect(r).not.toBeNull();
    expect(r.branch_id).toBe("hook_failure");
    expect(r.affected_stage).toBe("hook");
    expect(r.severity).toBe("warn");
  });

  it("FIRES when hook is 'critical'", () => {
    const r = evaluate({ plan: PLAN, observed: observedAbove(2000), funnelStates: [critHookState] });
    expect(r).not.toBeNull();
    expect(r.severity).toBe("critical");
  });

  it("does NOT fire below CI floor (impressions < 300)", () => {
    expect(evaluate({ plan: PLAN, observed: observedAbove(100), funnelStates: [warnHookState] })).toBeNull();
  });

  it("does NOT fire on unmeasured hook (master §5 — unmeasured never triggers)", () => {
    expect(evaluate({ plan: PLAN, observed: observedAbove(1000), funnelStates: [unmeasuredHook] })).toBeNull();
  });

  it("returns a stable_id (same across calls with same inputs)", () => {
    const r1 = evaluate({ plan: PLAN, observed: observedAbove(500), funnelStates: [warnHookState] });
    const r2 = evaluate({ plan: PLAN, observed: observedAbove(500), funnelStates: [warnHookState] });
    expect(r1.stable_id).toBe(r2.stable_id);
  });

  it("recommends only Meta-safe-zone fix levers (creative_rotation, add_creative)", () => {
    const r = evaluate({ plan: PLAN, observed: observedAbove(500), funnelStates: [warnHookState] });
    const types = r.recommendations.map((x) => x.action_type);
    expect(types).toContain("creative_rotation");
    expect(types).toContain("add_creative_to_existing_adset");
    // Reset-triggering actions are conflict-card-only per master §15
    expect(types).not.toContain("audience_edit");
    expect(types).not.toContain("budget_change_over_20pct");
  });

  it("next_evaluation_in_hours pulls from creative_rotation cadence (3 days)", () => {
    const r = evaluate({ plan: PLAN, observed: observedAbove(500), funnelStates: [warnHookState] });
    expect(r.next_evaluation_in_hours).toBe(72);
  });

  it("identifies contributing video ads with hook_rate < band.low_pct", () => {
    const perAd = [
      { ad_id: "a1", creative_type: "video", hook_rate_pct: 10 },  // below 25 → contributing
      { ad_id: "a2", creative_type: "video", hook_rate_pct: 30 },  // within band → not
      { ad_id: "s1", creative_type: "static", hook_rate_pct: 5 },  // static → never
    ];
    const r = evaluate({ plan: PLAN, observed: observedAbove(1000, perAd), funnelStates: [warnHookState] });
    expect(r.finding.contributing_ads).toEqual(["a1"]);
  });

  it("returns null when no plan provided", () => {
    expect(evaluate({ plan: null, observed: observedAbove(), funnelStates: [warnHookState] })).toBeNull();
  });

  it("returns null when no hook state in funnelStates", () => {
    expect(evaluate({ plan: PLAN, observed: observedAbove(), funnelStates: [] })).toBeNull();
  });

  it("propagates rule_confidence_at_fire from band confidence (folklore-aware)", () => {
    const lowConfidence = { ...warnHookState, confidence: "low" };
    const r = evaluate({ plan: PLAN, observed: observedAbove(500), funnelStates: [lowConfidence] });
    expect(r.rule_confidence_at_fire).toBe("low");
  });
});
