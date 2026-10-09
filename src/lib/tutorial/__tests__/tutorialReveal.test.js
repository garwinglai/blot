import { describe, it, expect } from "vitest";
import { nextRevealStage } from "../tutorialSteps";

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
});
