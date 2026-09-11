import { describe, it, expect } from "vitest";
import { nextRevealStage } from "../tutorialSteps";
import { TUTORIAL_SCRIPT } from "../tutorialScript";

/**
 * ⚠️ A STEP THAT STOPS REVEALING DOES NOT ERROR, IT JUST GOES QUIET. Each part of
 * a step block advances the next by reporting that it finished, so a shape nobody
 * anticipated simply stalls — and what stalls last is the sentence telling the
 * owner what to do ("Open Brand and check what I have on you"), plus the card
 * that does it. Walking every real step here is the only way that gets caught
 * without walking the tutorial by hand.
 */

/** Replay the chain the way TutorialStepBlock does, and report where it ends. */
function walk({ hasList, hasTail }) {
  const seen = ["lines"];
  let stage = "lines";
  for (let i = 0; i < 5 && stage !== "done"; i++) {
    stage = nextRevealStage(stage, { hasList, hasTail });
    seen.push(stage);
  }
  return { stage, seen };
}

describe("the order a step reveals itself in", () => {
  it("ends at done for every combination of parts", () => {
    for (const hasList of [true, false]) {
      for (const hasTail of [true, false]) {
        const { stage } = walk({ hasList, hasTail });
        expect(stage, `list=${hasList} tail=${hasTail} never finished`).toBe("done");
      }
    }
  });

  it("puts the list between the two pieces of prose", () => {
    expect(walk({ hasList: true, hasTail: true }).seen).toEqual([
      "lines", "bullets", "tail", "done",
    ]);
  });

  it("skips straight past parts a step does not have", () => {
    expect(walk({ hasList: false, hasTail: true }).seen).toEqual(["lines", "tail", "done"]);
    expect(walk({ hasList: true, hasTail: false }).seen).toEqual(["lines", "bullets", "done"]);
    expect(walk({ hasList: false, hasTail: false }).seen).toEqual(["lines", "done"]);
  });

  /**
   * ⚠️ EVERY REAL STEP, NOT A SAMPLE. The shapes in the script drift as copy is
   * edited — a step gains a `cta`, another loses its bullets — and the chain has
   * to keep terminating through all of it.
   */
  it("finishes every step in the actual script", () => {
    const ids = Object.keys(TUTORIAL_SCRIPT);
    expect(ids.length).toBeGreaterThan(5);
    for (const id of ids) {
      const s = TUTORIAL_SCRIPT[id];
      const hasList = Boolean(s.bullets?.length || s.ranked?.length);
      const hasTail = Boolean(s.after?.length || s.cta);
      expect(walk({ hasList, hasTail }).stage, `step "${id}" never finished revealing`).toBe("done");
    }
  });

  /**
   * ⚠️ THE STEP THIS WAS REPORTED ON. Its opening line is one short sentence, so
   * when only `lines` was typed the owner got forty characters of typewriter and
   * then six bullets and two paragraphs at once. It must have all three parts, or
   * the bug being fixed here is not the bug being tested.
   */
  /**
   * ⚠️ ASKED OF EVERY STEP WITH A LIST, NOT OF ONE NAMED STEP. This used to pin
   * the `brand` step by name, on the reasoning that its menu bullets were the
   * case the bug was reported on. Then those bullets were cut as redundant and
   * the test failed while describing nothing: the shape it guards had simply
   * moved to other steps. The invariant was never about Brand.
   *
   * ⚠️ THE BUG IT GUARDS: a step whose opening is one short sentence and whose
   * body is a list gave the owner forty characters of typewriter and then the
   * entire rest of the block at once, which reads as the effect being broken
   * rather than as Blot writing. Closing prose is what gives the list something
   * to hand off to.
   */
  it("puts closing prose after every list", () => {
    const withList = Object.entries(TUTORIAL_SCRIPT)
      .filter(([, s]) => s.bullets?.length || s.ranked?.length);
    // If this ever hits zero the test has stopped testing anything.
    expect(withList.length, "some step has a list").toBeGreaterThan(0);
    for (const [id, step] of withList) {
      expect(step.lines?.length, `${id} opening line`).toBeGreaterThan(0);
      expect(
        Boolean(step.after?.length || step.cta),
        `${id} closing prose, which is what used to arrive unannounced`,
      ).toBe(true);
    }
  });
});
