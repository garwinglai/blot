import { describe, it, expect } from "vitest";
import {
  ANGLE_STRATEGIES,
  RETIRED_ANGLE_STRATEGIES,
  angleStrategyGuidance,
} from "../frameworks";

describe("angle strategies", () => {
  it("has no duplicates", () => {
    expect(new Set(ANGLE_STRATEGIES).size).toBe(ANGLE_STRATEGIES.length);
  });

  it("every strategy has its own guidance", () => {
    for (const id of ANGLE_STRATEGIES) {
      const guidance = angleStrategyGuidance(id);
      expect(guidance, `${id} has no guidance`).toBeTruthy();
      // The fallback is pain's line. Any strategy silently resolving to it is one
      // the copy prompt cannot actually steer.
      if (id !== "pain") expect(guidance).not.toBe(angleStrategyGuidance("pain"));
    }
  });

  it("carries the two levers added 2026-09-08", () => {
    expect(ANGLE_STRATEGIES).toContain("objection");
    expect(ANGLE_STRATEGIES).toContain("comparison");
  });

  // ⚠️ The two new levers can both be used to say something untrue — a belief
  // invented so it can be knocked down, or a competitor claim the facts do not
  // support. Both guidance lines have to carry that limit, the same way social_proof
  // and offer do.
  it("the levers that can fabricate say so in their own guidance", () => {
    for (const id of ["objection", "comparison", "social_proof", "offer"]) {
      expect(angleStrategyGuidance(id), `${id} states no limit`).toMatch(/never|only valid/i);
    }
  });
});

describe("retired strategies", () => {
  it("desire is retired and can no longer be proposed", () => {
    expect(RETIRED_ANGLE_STRATEGIES).toContain("desire");
    expect(ANGLE_STRATEGIES).not.toContain("desire");
  });

  // ⚠️ Cohorts generated before the retirement have angle_strategy: "desire" stored
  // on them. Dropping the guidance would silently render them as `pain`.
  it("a retired strategy still renders its own meaning for stored cohorts", () => {
    expect(angleStrategyGuidance("desire")).toMatch(/aspiration/i);
    expect(angleStrategyGuidance("desire")).not.toBe(angleStrategyGuidance("pain"));
  });

  it("a genuinely unknown strategy still falls back rather than throwing", () => {
    expect(angleStrategyGuidance("nonsense")).toBe(angleStrategyGuidance("pain"));
  });
});
