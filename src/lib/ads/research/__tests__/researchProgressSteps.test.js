import { describe, it, expect } from "vitest";
import {
  RESEARCH_STEPS,
  currentResearchStep,
  stepState,
  stepsForRun,
  stepStates,
} from "../researchProgressSteps";

const ev = (...steps) => steps.map((step) => ({ step }));

describe("currentResearchStep", () => {
  it("treats a run with no events yet as started, never as stalled", () => {
    expect(currentResearchStep([]).step).toBe("started");
    expect(currentResearchStep().step).toBe("started");
  });

  it("advances as each phase arrives", () => {
    expect(currentResearchStep(ev("started")).step).toBe("started");
    expect(currentResearchStep(ev("started", "searching")).step).toBe("searching");
    expect(currentResearchStep(ev("started", "searching", "picking")).step).toBe("picking");
    expect(currentResearchStep(ev("started", "searching", "picking", "libraries")).step).toBe("libraries");
  });

  /**
   * ⚠️ THE ENGINE EMITS `done` BEFORE THE ROUTE EMITS `saving`, so the newest
   * event is not the furthest phase. Reading "the latest event" would send the
   * checklist backwards at the very end of a run, which is the one moment
   * someone is watching it closely.
   */
  it("does not go backwards when an event arrives out of pipeline order", () => {
    const out = currentResearchStep(ev("started", "searching", "libraries", "picking"));
    expect(out.step).toBe("libraries");
  });

  it("ignores events it does not know about, like `done`", () => {
    expect(currentResearchStep(ev("started", "searching", "done")).step).toBe("searching");
  });

  it("survives malformed events without throwing", () => {
    expect(currentResearchStep([null, {}, { step: "searching" }, undefined]).step).toBe("searching");
    expect(currentResearchStep("nonsense").step).toBe("started");
  });

  it("reports an index the renderer can compare against", () => {
    expect(currentResearchStep(ev("started", "searching")).index).toBe(1);
    expect(currentResearchStep(ev("started", "searching", "picking", "libraries", "reading", "saving")).index)
      .toBe(RESEARCH_STEPS.length - 1);
  });
});

describe("stepState", () => {
  it("marks earlier phases complete, the current one active, later ones pending", () => {
    const { index } = currentResearchStep(ev("started", "searching", "picking"));
    expect(stepState("searching", index)).toBe("complete");
    expect(stepState("picking", index)).toBe("active");
    expect(stepState("libraries", index)).toBe("pending");
    expect(stepState("saving", index)).toBe("pending");
  });

  it("calls an unknown phase pending rather than crashing the checklist", () => {
    expect(stepState("nonsense", 2)).toBe("pending");
  });

  it("has exactly one active phase at any moment", () => {
    for (let at = 0; at < RESEARCH_STEPS.length; at += 1) {
      const active = RESEARCH_STEPS.filter((s) => stepState(s, at) === "active");
      expect(active).toHaveLength(1);
    }
  });
});

describe("stepsForRun", () => {
  it("a found run goes through every phase", () => {
    expect(stepsForRun({ named: false })).toEqual(RESEARCH_STEPS);
  });

  /**
   * ⚠️ TICKING "DECIDING WHO ACTUALLY COMPETES WITH YOU" ON A NAMED RUN CLAIMS A
   * JUDGEMENT THE OWNER MADE, not one Blot made. The engine skips the search and
   * the pick entirely when brands are named, so a checklist that still lists them
   * is describing a different run.
   */
  it("a named run skips the two phases it never performs", () => {
    const steps = stepsForRun({ named: true });
    expect(steps).not.toContain("searching");
    expect(steps).not.toContain("picking");
    expect(steps).toEqual(["started", "libraries", "reading", "angles", "saving"]);
  });

  it("still has exactly one active phase on a named run", () => {
    const { index } = currentResearchStep([{ step: "started" }, { step: "libraries" }]);
    const active = stepsForRun({ named: true }).filter((s) => stepState(s, index) === "active");
    expect(active).toEqual(["libraries"]);
  });
});

describe("stepStates", () => {
  /**
   * ⚠️ THE BUG THIS EXISTS FOR: the checklist landed with every row grey. A run
   * takes a minute, and opening on a screen with no motion reads as broken.
   */
  it("lights the first visible phase the moment a run starts", () => {
    const rows = stepStates([], { named: false });
    expect(rows[0]).toEqual({ step: "searching", state: "active" });
    expect(rows.filter((r) => r.state === "active")).toHaveLength(1);
  });

  it("does the same for a named run, whose first visible phase is different", () => {
    const rows = stepStates([{ step: "started" }], { named: true });
    expect(rows[0]).toEqual({ step: "libraries", state: "active" });
  });

  it("advances one phase at a time as each is reported", () => {
    const seen = [{ step: "started" }, { step: "searching" }, { step: "picking" }];
    const rows = stepStates(seen, { named: false });
    expect(rows.find((r) => r.step === "searching").state).toBe("complete");
    expect(rows.find((r) => r.step === "picking").state).toBe("active");
    expect(rows.find((r) => r.step === "libraries").state).toBe("pending");
  });

  it("never shows two phases as active at once", () => {
    const runs = [[], [{ step: "searching" }], [{ step: "libraries" }], [{ step: "saving" }]];
    for (const p of runs) {
      expect(stepStates(p, { named: false }).filter((r) => r.state === "active")).toHaveLength(1);
    }
  });

  it("hides `started` itself, which is a moment rather than a task", () => {
    expect(stepStates([], { named: false }).map((r) => r.step)).not.toContain("started");
  });
});
