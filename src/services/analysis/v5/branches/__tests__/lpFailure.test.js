import { describe, it, expect } from "vitest";
import { evaluate, branchId } from "../lpFailure";

const PLAN = { id: "plan-1", version: 1 };
const warnLpv = { stage: "lpv", state: "fail", severity: "warn", observed_pct: 60, expected_band: { low_pct: 80, high_pct: 92 }, confidence: "moderate" };

describe("lpFailure branch — master §10 + §17", () => {
  it("exports branchId", () => expect(branchId).toBe("lp_failure"));

  it("does NOT fire below 100-click CI floor", () => {
    expect(evaluate({ plan: PLAN, observed: { aggregates: { clicks: 50 } }, funnelStates: [warnLpv] })).toBeNull();
  });

  it("FIRES at warn with clicks ≥ 100", () => {
    const r = evaluate({ plan: PLAN, observed: { aggregates: { clicks: 200 } }, funnelStates: [warnLpv] });
    expect(r.branch_id).toBe("lp_failure");
  });

  it("recommends lp_change + link_landing_page_change", () => {
    const r = evaluate({ plan: PLAN, observed: { aggregates: { clicks: 200 } }, funnelStates: [warnLpv] });
    expect(r.recommendations.map((x) => x.action_type)).toEqual(["lp_change", "link_landing_page_change"]);
  });

  it("threads injected diagnostic services into finding.diagnostics", () => {
    const services = { pixelHealth: { status: "may_not_fire_reliably" }, urlAvailability: { status: 200 }, pageSpeed: { lcp_ms: 3500 }, mobileDesktopSplit: { mobile_ctr: 1.2 } };
    const r = evaluate({ plan: PLAN, observed: { aggregates: { clicks: 200 } }, funnelStates: [warnLpv], services });
    expect(r.finding.diagnostics.pixelHealth.status).toBe("may_not_fire_reliably");
    expect(r.finding.diagnostics.urlAvailability.status).toBe(200);
  });
});
