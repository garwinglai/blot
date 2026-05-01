import { describe, it, expect } from "vitest";
import { applyLikelyConsequence } from "../applyLikelyConsequence";

const hookFailing = { branch_id: "hook_failure", affected_stage: "hook", finding: {} };
const clickFailing = { branch_id: "click_failure", affected_stage: "click", finding: {} };
const lpFailing = { branch_id: "lp_failure", affected_stage: "lpv", finding: {} };
const atcFailing = { branch_id: "atc_failure", affected_stage: "atc", finding: {} };
const purchaseFailing = { branch_id: "checkout_friction", affected_stage: "purchase", finding: {} };

describe("applyLikelyConsequence — master §10", () => {
  it("returns findings unchanged when only one stage fails", () => {
    const states = [{ stage: "click", severity: "warn" }];
    const r = applyLikelyConsequence({ findings: [clickFailing], funnelStates: states });
    expect(r[0].finding.likely_consequence_of).toBeUndefined();
  });

  it("annotates downstream when N + N-1 both fail (hook + click)", () => {
    const states = [
      { stage: "hook", severity: "critical" },
      { stage: "click", severity: "warn" },
    ];
    const r = applyLikelyConsequence({ findings: [hookFailing, clickFailing], funnelStates: states });
    const click = r.find((f) => f.branch_id === "click_failure");
    expect(click.finding.likely_consequence_of).toEqual(["hook_failure"]);
    // hook (upstream) is NOT annotated
    const hook = r.find((f) => f.branch_id === "hook_failure");
    expect(hook.finding.likely_consequence_of).toBeUndefined();
  });

  it("annotates only the immediate upstream (multi-stage chain)", () => {
    const states = [
      { stage: "hook", severity: "critical" },
      { stage: "click", severity: "warn" },
      { stage: "lpv", severity: "warn" },
      { stage: "atc", severity: "warn" },
      { stage: "purchase", severity: "critical" },
    ];
    const r = applyLikelyConsequence({
      findings: [hookFailing, clickFailing, lpFailing, atcFailing, purchaseFailing],
      funnelStates: states,
    });
    const byBranch = Object.fromEntries(r.map((f) => [f.branch_id, f]));
    expect(byBranch.click_failure.finding.likely_consequence_of).toEqual(["hook_failure"]);
    expect(byBranch.lp_failure.finding.likely_consequence_of).toEqual(["click_failure"]);
    expect(byBranch.atc_failure.finding.likely_consequence_of).toEqual(["lp_failure"]);
    expect(byBranch.checkout_friction.finding.likely_consequence_of).toEqual(["atc_failure"]);
    expect(byBranch.hook_failure.finding.likely_consequence_of).toBeUndefined();
  });

  it("does NOT annotate when upstream is healthy (gap in chain)", () => {
    const states = [
      { stage: "hook", severity: "ok" },
      { stage: "click", severity: "ok" },
      { stage: "lpv", severity: "warn" }, // primary, click above is fine
      { stage: "atc", severity: "warn" },
    ];
    const r = applyLikelyConsequence({ findings: [lpFailing, atcFailing], funnelStates: states });
    const lp = r.find((f) => f.branch_id === "lp_failure");
    expect(lp.finding.likely_consequence_of).toBeUndefined();
    const atc = r.find((f) => f.branch_id === "atc_failure");
    expect(atc.finding.likely_consequence_of).toEqual(["lp_failure"]); // lpv → atc chain holds
  });

  it("returns same array (length-wise) — pure annotation, no add/remove", () => {
    const states = [{ stage: "hook", severity: "critical" }, { stage: "click", severity: "warn" }];
    const findings = [hookFailing, clickFailing];
    const r = applyLikelyConsequence({ findings, funnelStates: states });
    expect(r).toHaveLength(findings.length);
  });
});
