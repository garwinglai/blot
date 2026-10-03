import { describe, it, expect } from "vitest";
import { renderPhaseBrief } from "../phaseBrief";
import { PHASES } from "../../phase";

const research = { gaps: [{ id: "lead_value", label: "What a lead is worth", why: "it sets the goal", fix: { kind: "ask" } }] };

describe("the gaps step on the turn its questions first appear", () => {
  it("says the owner's last words answered the step before, so every question is asked", () => {
    const brief = renderPhaseBrief(PHASES.GAPS, { research, gapsFirstAsk: true });
    expect(brief).toContain("THEY HAVE NOT SEEN THESE QUESTIONS YET");
    expect(brief).toContain("skipped the step before this one, not these");
    // The line above the step's brief must not tell it to treat the tap as skipping these.
    expect(brief).toContain("answered the step BEFORE this one");
    expect(brief).not.toContain("If they skipped a question, say plainly what you will use instead");
  });

  it("says nothing of it once the questions have been put", () => {
    const later = renderPhaseBrief(PHASES.GAPS, { research });
    expect(later).not.toContain("THEY HAVE NOT SEEN THESE QUESTIONS YET");
    expect(later).toContain("If they skipped a question, say plainly what you will use instead");
  });
});
