import { describe, it, expect } from "vitest";
import { advanceRevealStage, nextRevealStage } from "../tutorialSteps";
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

/**
 * ⚠️ THE PRODUCTS STEP IS TWO BLOCKS WEARING ONE NAME, and that is what broke it.
 * While the scrape runs it has no list, no closing line and no card; the moment
 * the scrape answers — with products, or with nothing, which is the
 * add-one-by-hand path — it gains all four paragraphs, the list, the closing line
 * and two task rows. The new parts mount already-settled and report at once.
 *
 * ⚠️ THE REPORTS ARRIVE OUT OF ORDER, WHICH IS THE POINT. The closing line is
 * about 220ms of typing and the four bullets are about 360ms of stagger, so the
 * list reports LAST — after the block has already reached "done". A chain that
 * simply took the next stage went back to "tail" on that late report, and nothing
 * was left to report "tail" a second time. The block stopped there forever, so
 * the card never rendered and the step could not be completed.
 */
describe("a step that is rewritten mid-reveal", () => {
  const PARTS = { hasList: true, hasTail: true };

  it("does not go backwards when a late part reports", () => {
    expect(advanceRevealStage("done", "bullets", PARTS)).toBe("done");
    expect(advanceRevealStage("done", "lines", PARTS)).toBe("done");
    expect(advanceRevealStage("tail", "lines", PARTS)).toBe("tail");
  });

  it("still moves forward when the report is the next one due", () => {
    expect(advanceRevealStage("lines", "lines", PARTS)).toBe("bullets");
    expect(advanceRevealStage("bullets", "bullets", PARTS)).toBe("tail");
    expect(advanceRevealStage("tail", "tail", PARTS)).toBe("done");
  });

  /**
   * The actual sequence the products step produced: it settled with no parts,
   * grew them, and then heard from the tail and the list in that order.
   */
  it("reaches the card whatever order the new parts report in", () => {
    let stage = advanceRevealStage("lines", "lines", { hasList: false, hasTail: false });
    expect(stage, "the waiting block settles with nothing to reveal").toBe("done");
    stage = advanceRevealStage(stage, "tail", PARTS);
    stage = advanceRevealStage(stage, "bullets", PARTS);
    expect(stage).toBe("done");
  });
});
