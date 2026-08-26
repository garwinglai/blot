import { describe, it, expect } from "vitest";
import { detectFrequencyFatigue, detectCTRDecline } from "@/playbooks/creativeFatiguePlaybook";
import { isBelowBenchmark } from "@/playbooks/funnelBenchmarkPlaybook";
import { calculateScaledBudget, shouldPauseAfterCPARise } from "@/playbooks/scalingPlaybook";
import { isTestReady, calculateTestBudget } from "@/playbooks/testingMethodologyPlaybook";

describe("detectFrequencyFatigue", () => {
  it("ok below prospecting threshold", () => { expect(detectFrequencyFatigue(2.9)).toBe("ok"); });
  it("watch at prospecting threshold", () => { expect(detectFrequencyFatigue(3.0)).toBe("watch"); });
  it("ok below retargeting threshold", () => { expect(detectFrequencyFatigue(4.9, true)).toBe("ok"); });
  it("watch at retargeting threshold", () => { expect(detectFrequencyFatigue(5.0, true)).toBe("watch"); });
});

describe("detectCTRDecline", () => {
  it("ok with 9% decline in 1 week", () => { expect(detectCTRDecline(1.82, 2.0, 1)).toBe("ok"); });
  it("early with 11% decline in 1 week", () => { expect(detectCTRDecline(1.78, 2.0, 1)).toBe("early"); });
  it("critical with 21% decline in 2 weeks", () => { expect(detectCTRDecline(1.58, 2.0, 2)).toBe("critical"); });
  it("ok with negative decline (improvement)", () => { expect(detectCTRDecline(2.5, 2.0, 1)).toBe("ok"); });
});

describe("isBelowBenchmark", () => {
  it("true at 49% of benchmark", () => { expect(isBelowBenchmark(0.49, 1.0)).toBe(true); });
  it("false at 51% of benchmark", () => { expect(isBelowBenchmark(0.51, 1.0)).toBe(false); });
  it("false with null benchmark", () => { expect(isBelowBenchmark(0.5, null)).toBe(false); });
});

describe("calculateScaledBudget", () => {
  it("scales by 15% by default", () => { expect(calculateScaledBudget(10000)).toBe(11500); });
  it("caps at 20%", () => { expect(calculateScaledBudget(10000, 25)).toBe(12000); });
  it("returns 0 for zero input", () => { expect(calculateScaledBudget(0)).toBe(0); });
});

describe("shouldPauseAfterCPARise", () => {
  it("true when CPA rises > 15%", () => { expect(shouldPauseAfterCPARise(3500, 3000)).toBe(true); });
  it("false when CPA rises < 15%", () => { expect(shouldPauseAfterCPARise(3400, 3000)).toBe(false); });
});

describe("isTestReady", () => {
  it("not ready with < 3 days", () => { expect(isTestReady(6000, 30, 2).ready).toBe(false); });
  it("not ready with < 5000 impressions", () => { expect(isTestReady(4000, 30, 5).ready).toBe(false); });
  it("ready when all thresholds met", () => { expect(isTestReady(6000, 30, 4).ready).toBe(true); });
});

describe("calculateTestBudget", () => {
  it("calculates 2x CPA per variation", () => { expect(calculateTestBudget(3000, 3)).toBe(18000); });
  it("returns 0 for zero CPA", () => { expect(calculateTestBudget(0)).toBe(0); });
});
