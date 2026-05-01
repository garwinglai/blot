import { describe, it, expect } from "vitest";
import { findConflicts } from "../findConflicts";

const scaleFinding = { branch_id: "scale_signal", affected_stage: null };
const killFinding = { branch_id: "kill_signal", affected_stage: null };
const driftFinding = { branch_id: "input_drift", affected_stage: null };
const hookFailing = { branch_id: "hook_failure", affected_stage: "hook", confidence: "high", finding: {} };
const clickFailing = { branch_id: "click_failure", affected_stage: "click", confidence: "moderate", finding: {} };
const lpFailing = { branch_id: "lp_failure", affected_stage: "lpv", confidence: "moderate", finding: {} };

describe("findConflicts — master §13 (4 conflict types)", () => {
  it("returns [] when no findings", () => {
    expect(findConflicts({ findings: [] })).toEqual([]);
  });

  it("Type 1: scale_signal + funnel-stage failure", () => {
    const r = findConflicts({ findings: [scaleFinding, hookFailing] });
    expect(r.some((c) => c.type === "scale_vs_stage_failure")).toBe(true);
  });

  it("Type 2: kill_signal + recent user_actioned finding", () => {
    const recentActions = [{ signal_data: { user_actioned_finding_id: "abc" } }];
    const r = findConflicts({ findings: [killFinding], recentActions });
    expect(r.some((c) => c.type === "kill_vs_recent_action")).toBe(true);
  });

  it("Type 2 does NOT fire when no recent user_actioned", () => {
    const r = findConflicts({ findings: [killFinding], recentActions: [] });
    expect(r.some((c) => c.type === "kill_vs_recent_action")).toBe(false);
  });

  it("Type 3: input_drift + active scale_signal", () => {
    const r = findConflicts({ findings: [driftFinding, scaleFinding] });
    expect(r.some((c) => c.type === "drift_vs_scale")).toBe(true);
  });

  it("Type 4: multiple primary stage failures with no chain", () => {
    const r = findConflicts({ findings: [hookFailing, clickFailing] });
    expect(r.some((c) => c.type === "multiple_primary_stage_failures")).toBe(true);
  });

  it("Type 4 does NOT fire when stage failures are likely_consequence_of upstream", () => {
    const downstream = { ...lpFailing, finding: { likely_consequence_of: ["click_failure"] } };
    const r = findConflicts({ findings: [hookFailing, downstream] });
    // hookFailing is still primary (no consequence_of), but only one primary → no Type 4
    expect(r.some((c) => c.type === "multiple_primary_stage_failures")).toBe(false);
  });

  it("Blot stays neutral — no recommended_option key on conflicts (master §13)", () => {
    const r = findConflicts({ findings: [scaleFinding, hookFailing] });
    for (const c of r) expect(c.recommended_option).toBeUndefined();
  });

  it("each conflict has competing_recommendations[] and user_decision_required", () => {
    const r = findConflicts({ findings: [scaleFinding, hookFailing, clickFailing] });
    for (const c of r) {
      expect(Array.isArray(c.competing_recommendations)).toBe(true);
      expect(c.competing_recommendations.length).toBeGreaterThanOrEqual(2);
      expect(c.user_decision_required).toBe(true);
    }
  });

  it("each option has pro/con/expected_outcome_if_taken/confidence", () => {
    const r = findConflicts({ findings: [scaleFinding, hookFailing] });
    for (const c of r) {
      for (const opt of c.competing_recommendations) {
        expect(opt).toHaveProperty("pro");
        expect(opt).toHaveProperty("con");
        expect(opt).toHaveProperty("expected_outcome_if_taken");
        expect(opt).toHaveProperty("confidence");
      }
    }
  });
});
