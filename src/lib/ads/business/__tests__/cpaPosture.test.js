import { describe, it, expect } from "vitest";
import { CPA_POSTURES, postureToBufferPct } from "../cpaPosture";
import { computeTargetCpa } from "../computeTargetCpa";

describe("cpaPosture — posture → contribution buffer", () => {
  it("maps each posture to a buffer within computeTargetCpa's documented range", () => {
    expect(postureToBufferPct("scale_volume")).toBe(0.20);
    expect(postureToBufferPct("balanced")).toBe(0.30);
    expect(postureToBufferPct("protect_margin")).toBe(0.40);
    // All inside the [0, 0.5) sane range computeTargetCpa accepts.
    for (const p of CPA_POSTURES) {
      const b = postureToBufferPct(p);
      expect(b).toBeGreaterThan(0);
      expect(b).toBeLessThan(0.5);
    }
  });

  it("balanced maps to 0.30 so the established golden path is unchanged", () => {
    expect(postureToBufferPct("balanced")).toBe(0.30);
  });

  it("falls back to balanced for an unknown/omitted posture (target CPA never wrong)", () => {
    expect(postureToBufferPct(undefined)).toBe(0.30);
    expect(postureToBufferPct("nonsense")).toBe(0.30);
  });

  it("scale_volume yields a HIGHER target CPA than protect_margin (more aggressive)", () => {
    // $45 AOV, 55% margin → gross margin $24.75. Aggressive pays more per sale.
    const aov = 4500, margin = 55;
    const scale = computeTargetCpa(aov, margin, postureToBufferPct("scale_volume"));
    const balanced = computeTargetCpa(aov, margin, postureToBufferPct("balanced"));
    const protect = computeTargetCpa(aov, margin, postureToBufferPct("protect_margin"));
    expect(scale).toBeGreaterThan(balanced);
    expect(balanced).toBeGreaterThan(protect);
    // Even the aggressive posture stays below break-even (gross margin), never a wash.
    expect(scale).toBeLessThan(Math.floor(aov * (margin / 100)));
  });
});
