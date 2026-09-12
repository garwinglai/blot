import { describe, it, expect } from "vitest";
import { assessAngleFidelity, summarizeFidelityGaps } from "../angleFidelity";

// A fully-locked angle — everything the user agreed to is present, so generation
// builds exactly what was discussed and there's nothing to surface.
const FULL_ANGLE = {
  label: "Looks like it belongs",
  angle_strategy: "identity",
  buyer_reason: "it doesn't look like a medical supply in my living room",
  body_framework: "HPPA",
  headline_strategy: "contradiction",
  awareness_level: "solution_aware",
  hook: "A pee pad you won't want to hide",
};

describe("assessAngleFidelity", () => {
  it("reports a complete angle as faithful with no gaps", () => {
    const r = assessAngleFidelity(FULL_ANGLE);
    expect(r.faithful).toBe(true);
    expect(r.gaps).toEqual([]);
  });

  it("flags a missing hook as HIGH — the approved line would be discarded", () => {
    const r = assessAngleFidelity({ ...FULL_ANGLE, hook: null });
    expect(r.faithful).toBe(false);
    const hookGap = r.gaps.find((g) => g.field === "hook");
    expect(hookGap.severity).toBe("high");
    expect(hookGap.effect).toMatch(/invents a generic opener/i);
  });

  it("treats a blank hook the same as a missing one", () => {
    const r = assessAngleFidelity({ ...FULL_ANGLE, hook: "   " });
    expect(r.gaps.some((g) => g.field === "hook")).toBe(true);
  });

  /**
   * ⚠️ OFFER_URGENCY USED TO BE THE SUBJECT HERE and it is a real framework now — the
   * awareness ladder routes most_aware to it, so picking it resolves to itself. AIDA is
   * the remaining stub, which is what this gap is actually for.
   */
  it("flags a chosen framework with no slots built (it silently falls back)", () => {
    const r = assessAngleFidelity({ ...FULL_ANGLE, body_framework: "AIDA" });
    const fw = r.gaps.find((g) => g.field === "body_framework");
    expect(fw.severity).toBe("medium");
    expect(fw.effect).toMatch(/falls back to HPPA/i);
  });

  it("does NOT flag a framework the awareness ladder can actually select", () => {
    // These three were stubs for the whole of v1 and the ladder routed past them. They
    // ship slot lists and worked examples now, so choosing one is honoured, not swapped.
    for (const id of ["HPPA", "BAB", "PROOF_REVERSAL", "OFFER_URGENCY"]) {
      expect(
        assessAngleFidelity({ ...FULL_ANGLE, body_framework: id }).gaps.some((g) => g.field === "body_framework"),
        id,
      ).toBe(false);
    }
    // The retired default is deliberately never flagged either.
    expect(assessAngleFidelity({ ...FULL_ANGLE, body_framework: "PAS" }).gaps.some((g) => g.field === "body_framework")).toBe(false);
  });

  it("flags a missing angle_strategy and buyer_reason as MEDIUM", () => {
    const r = assessAngleFidelity({ ...FULL_ANGLE, angle_strategy: null, buyer_reason: "" });
    expect(r.gaps.find((g) => g.field === "angle_strategy").severity).toBe("medium");
    expect(r.gaps.find((g) => g.field === "buyer_reason").severity).toBe("medium");
  });

  it("flags a missing headline_strategy as LOW", () => {
    const r = assessAngleFidelity({ ...FULL_ANGLE, headline_strategy: null });
    expect(r.gaps.find((g) => g.field === "headline_strategy").severity).toBe("low");
  });

  it("handles a null / empty angle without throwing", () => {
    const r = assessAngleFidelity(null);
    expect(r.faithful).toBe(false);
    expect(r.gaps.length).toBeGreaterThan(0);
  });
});

describe("summarizeFidelityGaps", () => {
  it("returns an empty string when faithful", () => {
    expect(summarizeFidelityGaps(assessAngleFidelity(FULL_ANGLE))).toBe("");
  });

  it("lists field(severity) pairs for a sparse angle", () => {
    const s = summarizeFidelityGaps(assessAngleFidelity({ label: "bare", hook: null }));
    expect(s).toMatch(/hook\(high\)/);
  });
});
