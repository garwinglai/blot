import { describe, it, expect } from "vitest";
import { isEcomAnalyzerObjective, objectiveAgnosticLabel } from "../objectiveGuard";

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
