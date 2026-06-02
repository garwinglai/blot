import { describe, it, expect } from "vitest";
import { precomputeStrategyIndependent } from "../precomputeStrategyIndependent";
import { computeTargetCpa } from "@/lib/ads/business/computeTargetCpa";
import { calculateBreakEvenROAS, calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";

describe("precomputeStrategyIndependent", () => {
  it("matches the canonical math for a standard ecom case (AOV $45, 55% margin)", () => {
    const out = precomputeStrategyIndependent({ valuePerConversionCents: 4500, marginPercent: 55 });
    expect(out.breakEvenRoas).toBe(calculateBreakEvenROAS(55));
    expect(out.breakEvenCpaCents).toBe(calculateBreakEvenCPA(4500, 55)); // 2475
    expect(out.targetCpaCents).toBe(computeTargetCpa(4500, 55, 0.30)); // 1732
    expect(out.targetCpaCents).toBe(1732);
    expect(out.breakEvenCpaCents).toBe(2475);
  });

  it("is value-agnostic: works for a lead-gen value-per-lead the same way", () => {
    // Value per lead $80, 100% "margin" (a lead's value is its full worth).
    const out = precomputeStrategyIndependent({ valuePerConversionCents: 8000, marginPercent: 100 });
    expect(out.targetCpaCents).toBe(computeTargetCpa(8000, 100, 0.30));
    expect(out.breakEvenCpaCents).toBe(8000);
  });

  it("honors a custom contribution buffer", () => {
    const out = precomputeStrategyIndependent({ valuePerConversionCents: 4500, marginPercent: 55, contributionBufferPct: 0 });
    expect(out.targetCpaCents).toBe(computeTargetCpa(4500, 55, 0)); // break-even pricing
    expect(out.contributionBufferPct).toBe(0);
  });

  it("returns zeros (no throw) for invalid economics", () => {
    const out = precomputeStrategyIndependent({ valuePerConversionCents: 0, marginPercent: 0 });
    expect(out.targetCpaCents).toBe(0);
    expect(out.breakEvenCpaCents).toBe(0);
    expect(out.breakEvenRoas).toBe(0);
  });
});
