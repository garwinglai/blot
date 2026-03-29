import { describe, it, expect } from "vitest";
import { chiSquareTest, chiSquarePValue, hasSignificantWinner } from "@/playbooks/statisticalSignificancePlaybook";
import { detectFrequencyFatigue, detectCTRDecline } from "@/playbooks/creativeFatiguePlaybook";
import { classifySegmentCPA, hasMinimumData } from "@/playbooks/segmentEfficiencyPlaybook";
import { isBelowBenchmark } from "@/playbooks/funnelBenchmarkPlaybook";
import { assessLoadTime } from "@/playbooks/landingPagePlaybook";
import { calculateScaledBudget, canScaleVertically, shouldPauseAfterCPARise } from "@/playbooks/scalingPlaybook";
import { idealBudgetSplit } from "@/playbooks/campaignStructurePlaybook";
import { isTestReady, calculateTestBudget } from "@/playbooks/testingMethodologyPlaybook";

describe("chiSquareTest", () => {
  it("detects significant difference", () => {
    const result = chiSquareTest(50, 1000, 80, 1000);
    expect(result.significant).toBe(true);
    expect(result.outperformancePct).toBeGreaterThan(0);
  });
  it("returns not significant for similar rates", () => {
    const result = chiSquareTest(50, 1000, 52, 1000);
    expect(result.significant).toBe(false);
  });
  it("handles zero conversions", () => {
    const result = chiSquareTest(0, 1000, 0, 1000);
    expect(result.pValue).toBe(1);
  });
  it("handles zero impressions", () => {
    const result = chiSquareTest(10, 0, 10, 0);
    expect(result.pValue).toBe(1);
  });
});

describe("chiSquarePValue", () => {
  it("returns ~1 for chiSq=0", () => {
    expect(chiSquarePValue(0)).toBe(1);
  });
  it("returns < 0.05 for chiSq=3.84", () => {
    expect(chiSquarePValue(3.84)).toBeLessThanOrEqual(0.055);
  });
  it("returns < 0.01 for chiSq=6.63", () => {
    expect(chiSquarePValue(6.63)).toBeLessThanOrEqual(0.015);
  });
});

describe("hasSignificantWinner", () => {
  it("true when p<0.05 and outperformance>=15%", () => {
    expect(hasSignificantWinner({ significant: true, outperformancePct: 16 })).toBe(true);
  });
  it("false when p>0.05", () => {
    expect(hasSignificantWinner({ significant: false, outperformancePct: 50 })).toBe(false);
  });
  it("false when outperformance < 15%", () => {
    expect(hasSignificantWinner({ significant: true, outperformancePct: 14 })).toBe(false);
  });
});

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

describe("classifySegmentCPA", () => {
  it("watch at 1.5x", () => { expect(classifySegmentCPA(4500, 3000)).toBe("watch"); });
  it("normal at 1.4x", () => { expect(classifySegmentCPA(4200, 3000)).toBe("normal"); });
  it("critical at 3x", () => { expect(classifySegmentCPA(9000, 3000)).toBe("critical"); });
  it("efficient at 0.5x", () => { expect(classifySegmentCPA(1500, 3000)).toBe("efficient"); });
  it("normal with null referenceCPA", () => { expect(classifySegmentCPA(5000, null)).toBe("normal"); });
  it("normal with zero referenceCPA", () => { expect(classifySegmentCPA(5000, 0)).toBe("normal"); });
});

describe("hasMinimumData", () => {
  it("true with sufficient data", () => { expect(hasMinimumData(50, 5000)).toBe(true); });
  it("false with low conversions", () => { expect(hasMinimumData(10, 5000)).toBe(false); });
  it("false with low impressions", () => { expect(hasMinimumData(50, 3000)).toBe(false); });
});

describe("isBelowBenchmark", () => {
  it("true at 49% of benchmark", () => { expect(isBelowBenchmark(0.49, 1.0)).toBe(true); });
  it("false at 51% of benchmark", () => { expect(isBelowBenchmark(0.51, 1.0)).toBe(false); });
  it("false with null benchmark", () => { expect(isBelowBenchmark(0.5, null)).toBe(false); });
});

describe("assessLoadTime", () => {
  it("ok at 2.9s", () => { expect(assessLoadTime(2.9)).toBe("ok"); });
  it("flag at 3.1s", () => { expect(assessLoadTime(3.1)).toBe("flag"); });
  it("critical at 5.1s", () => { expect(assessLoadTime(5.1)).toBe("critical"); });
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

describe("idealBudgetSplit", () => {
  it("splits 30/70", () => {
    const { testingCents, scalingCents } = idealBudgetSplit(10000);
    expect(testingCents).toBe(3000);
    expect(scalingCents).toBe(7000);
  });
  it("handles zero budget", () => {
    expect(idealBudgetSplit(0)).toEqual({ testingCents: 0, scalingCents: 0 });
  });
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
