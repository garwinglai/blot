import { describe, it, expect } from "vitest";
import { isEcomAnalyzerObjective, objectiveAgnosticLabel } from "../objectiveGuard";
import { runAnalysisPasses } from "../runAnalysisPasses";

describe("isEcomAnalyzerObjective", () => {
  it("runs the ecom analyzer for SALES and ambiguous/legacy objectives (zero regression)", () => {
    // The whole point: anything not CLEARLY non-ecom keeps today's behavior.
    expect(isEcomAnalyzerObjective("OUTCOME_SALES")).toBe(true);
    expect(isEcomAnalyzerObjective("SALES")).toBe(true);
    expect(isEcomAnalyzerObjective("CONVERSIONS")).toBe(true); // legacy
    expect(isEcomAnalyzerObjective(null)).toBe(true); // legacy plans, no objective
    expect(isEcomAnalyzerObjective(undefined)).toBe(true);
    expect(isEcomAnalyzerObjective("")).toBe(true);
    expect(isEcomAnalyzerObjective("SOMETHING_WE_DONT_KNOW")).toBe(true);
  });

  it("suppresses the ecom analyzer for clearly non-ecom objectives", () => {
    expect(isEcomAnalyzerObjective("OUTCOME_LEADS")).toBe(false);
    expect(isEcomAnalyzerObjective("LEADS")).toBe(false);
    expect(isEcomAnalyzerObjective("OUTCOME_TRAFFIC")).toBe(false);
    expect(isEcomAnalyzerObjective("OUTCOME_AWARENESS")).toBe(false);
    expect(isEcomAnalyzerObjective("OUTCOME_ENGAGEMENT")).toBe(false);
    expect(isEcomAnalyzerObjective("OUTCOME_APP_PROMOTION")).toBe(false);
    expect(isEcomAnalyzerObjective("outcome_leads")).toBe(false); // case-insensitive
  });
});

describe("objectiveAgnosticLabel", () => {
  it("maps objectives to plain-language business types", () => {
    expect(objectiveAgnosticLabel("OUTCOME_LEADS")).toBe("lead-gen");
    expect(objectiveAgnosticLabel("OUTCOME_TRAFFIC")).toBe("traffic");
    expect(objectiveAgnosticLabel("OUTCOME_AWARENESS")).toBe("awareness");
    expect(objectiveAgnosticLabel("OUTCOME_ENGAGEMENT")).toBe("engagement");
    expect(objectiveAgnosticLabel("OUTCOME_APP_PROMOTION")).toBe("app-install");
    expect(objectiveAgnosticLabel("OUTCOME_SALES")).toBe("this");
  });
});

describe("runAnalysisPasses M1 guard", () => {
  const snapshot = { skipped: false, campaign: { id: "c1" }, funnel: {}, ad_sets: [], ads: [] };

  it("short-circuits with objective_agnostic for a non-ecom objective (no passes run)", async () => {
    const out = await runAnalysisPasses({
      snapshot,
      plan: { plan_data: { objective: "OUTCOME_LEADS" } },
    });
    expect(out.objective_agnostic).toBe(true);
    expect(out.skip_reason).toBe("non_ecom_objective");
    expect(out.results).toEqual([]);
    expect(out.halted).toBe(true);
  });

  it("does NOT short-circuit for SALES (objective_agnostic absent, passes attempt to run)", async () => {
    const out = await runAnalysisPasses({
      snapshot,
      plan: { plan_data: { objective: "OUTCOME_SALES" } },
    });
    expect(out.objective_agnostic).toBeUndefined();
    // Passes ran (results populated) — exact contents depend on pass internals,
    // but the guard did not suppress them.
    expect(Array.isArray(out.results)).toBe(true);
  });

  it("does NOT short-circuit when objective is missing (legacy SALES plans)", async () => {
    const out = await runAnalysisPasses({ snapshot, plan: { plan_data: {} } });
    expect(out.objective_agnostic).toBeUndefined();
  });
});
