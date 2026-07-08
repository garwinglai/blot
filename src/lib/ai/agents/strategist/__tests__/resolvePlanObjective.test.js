import { describe, it, expect } from "vitest";
import { resolvePlanObjective } from "../sharedHelpers";

// Regression for the objective split-brain: top-level plan_data.objective was
// hardcoded to leadGen ? LEADS : SALES while the adaptive strategist's real
// choice sat in campaigns[0].objective — the brief showed Awareness, push
// would have shipped a SALES campaign. The emit wrapper must derive the
// top-level objective from the strategist's actual choice.
describe("resolvePlanObjective — plan objective comes from the strategist's choice", () => {
  const draftWithChoice = (objective) => ({
    blot_decisions: { proposed_plan_meta: { choice: { objective } } },
  });

  it("reads the adaptive strategist's choice (OUTCOME_ → Blot short format)", () => {
    expect(
      resolvePlanObjective({ workingDraft: draftWithChoice("OUTCOME_AWARENESS"), proposedPlan: null, leadGen: false }),
    ).toBe("AWARENESS");
    expect(
      resolvePlanObjective({ workingDraft: draftWithChoice("OUTCOME_TRAFFIC"), proposedPlan: null, leadGen: false }),
    ).toBe("TRAFFIC");
  });

  it("falls back to the articulated plan's campaigns[0].objective", () => {
    const proposedPlan = { campaigns: [{ objective: "OUTCOME_ENGAGEMENT" }] };
    expect(resolvePlanObjective({ workingDraft: {}, proposedPlan, leadGen: false })).toBe("ENGAGEMENT");
  });

  it("prefers the explicit choice over the campaigns fallback", () => {
    const proposedPlan = { campaigns: [{ objective: "OUTCOME_SALES" }] };
    expect(
      resolvePlanObjective({ workingDraft: draftWithChoice("OUTCOME_LEADS"), proposedPlan, leadGen: false }),
    ).toBe("LEADS");
  });

  it("falls back to the leadGen signal when no choice was articulated", () => {
    expect(resolvePlanObjective({ workingDraft: {}, proposedPlan: null, leadGen: true })).toBe("LEADS");
    expect(resolvePlanObjective({ workingDraft: {}, proposedPlan: null, leadGen: false })).toBe("SALES");
  });

  it("ignores an unmappable choice rather than emitting an unknown objective", () => {
    expect(
      resolvePlanObjective({ workingDraft: draftWithChoice("OUTCOME_APP_PROMOTION"), proposedPlan: null, leadGen: false }),
    ).toBe("SALES");
  });
});
