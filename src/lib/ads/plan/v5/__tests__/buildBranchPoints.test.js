import { describe, it, expect } from "vitest";
import { buildBranchPoints, BRANCH_IDS } from "../buildBranchPoints";

const MASTER_SECTION_10_BRANCH_IDS = [
  "input_drift",
  "observability_failure",
  "delivery_failure",
  "hook_failure",
  "click_failure",
  "lp_failure",
  "atc_failure",
  "checkout_friction",
  "scale_signal",
  "kill_signal",
  "conflict",
];

describe("buildBranchPoints", () => {
  it("returns exactly 11 branches", () => {
    const branches = buildBranchPoints();
    expect(branches).toHaveLength(11);
  });

  it("branch_ids match master Section 10 exactly", () => {
    const ids = buildBranchPoints().map((b) => b.branch_id);
    expect(ids).toEqual(MASTER_SECTION_10_BRANCH_IDS);
    expect(BRANCH_IDS).toEqual(MASTER_SECTION_10_BRANCH_IDS);
  });

  it("every branch carries a non-empty playbook_ref string", () => {
    for (const b of buildBranchPoints()) {
      expect(typeof b.playbook_ref).toBe("string");
      expect(b.playbook_ref.length).toBeGreaterThan(0);
    }
  });

  it("trigger_rule, alternatives, deterministic_diagnostics, user_action stay empty at draft", () => {
    for (const b of buildBranchPoints()) {
      expect(b.trigger_rule).toBe("");
      expect(b.alternatives).toEqual([]);
      expect(b.deterministic_diagnostics).toEqual([]);
      expect(b.user_action).toBe("");
    }
  });

  it("scale_signal and kill_signal reference scalingDecisionPlaybook", () => {
    const map = Object.fromEntries(buildBranchPoints().map((b) => [b.branch_id, b.playbook_ref]));
    expect(map.scale_signal).toMatch(/scalingDecisionPlaybook/);
    expect(map.kill_signal).toMatch(/scalingDecisionPlaybook/);
  });
});
