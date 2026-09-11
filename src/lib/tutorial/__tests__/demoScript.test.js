import { describe, it, expect } from "vitest";
import { DEMO_STAGES, DEMO_TITLE, DEMO_TOTAL_MS, nextDemoStage } from "../demoScript";

/**
 * The scripted template demo. See demoScript.js for why it is canned.
 */
describe("the template demo timeline", () => {
  /**
   * ⚠️ A STAGE THAT NEVER SCHEDULES THE NEXT ONE DOES NOT ERROR, IT JUST STOPS.
   * The modal drives itself one timer at a time, so a stage with no successor and
   * a non-zero duration would leave the demo frozen halfway with a Done button
   * and no explanation. Walking it here is the only way that gets caught without
   * sitting through it.
   */
  it("runs from the first stage to the last", () => {
    const seen = [DEMO_STAGES[0].id];
    let id = DEMO_STAGES[0].id;
    for (let i = 0; i < DEMO_STAGES.length + 2 && nextDemoStage(id); i += 1) {
      id = nextDemoStage(id);
      seen.push(id);
    }
    expect(seen).toEqual(DEMO_STAGES.map((s) => s.id));
  });

  /**
   * ⚠️ THE LAST STAGE HOLDS, WHICH IS WHY ITS DURATION IS ZERO. A demo that loops
   * restarts under somebody still reading the finished ad, which reads as a
   * glitch rather than as a replay.
   */
  it("ends on the result and stays there", () => {
    const last = DEMO_STAGES[DEMO_STAGES.length - 1];
    expect(last.result).toBe(true);
    expect(last.ms).toBe(0);
    expect(nextDemoStage(last.id)).toBeNull();
  });

  it("places every stage that is still moving", () => {
    for (const stage of DEMO_STAGES) {
      if (!stage.cursor) continue;
      expect(stage.cursor.x, stage.id).toBeGreaterThanOrEqual(0);
      expect(stage.cursor.x, stage.id).toBeLessThanOrEqual(100);
      expect(stage.cursor.y, stage.id).toBeLessThanOrEqual(100);
    }
  });

  /**
   * ⚠️ EVERY STAGE CARRIES ITS OWN SENTENCE, because the caption is the content
   * and the animation is the illustration. Somebody who looks away for two
   * seconds still has to be able to follow it.
   */
  it("narrates every stage in words", () => {
    for (const stage of DEMO_STAGES) {
      expect(stage.caption, stage.id).toBeTruthy();
    }
  });

  /**
   * ⚠️ SHORT ENOUGH TO WATCH. This sits between an owner and the panel they were
   * told to explore, so a minute-long film would be a wall rather than a demo.
   */
  it("is over in well under fifteen seconds", () => {
    expect(DEMO_TOTAL_MS).toBeLessThan(15000);
  });

  /** The owner asked for this exact title. */
  it("is labelled as a demo", () => {
    expect(DEMO_TITLE).toBe("Demo | Copying a template");
  });

  /**
   * ⚠️ THE TYPED LINE SHOWS THE "@" TAG, which is the one mechanic the demo
   * exists to teach: the product comes from the catalog rather than from a noun
   * they typed. A version without it is just somebody writing a sentence.
   */
  it("shows the product being tagged rather than named", () => {
    const typing = DEMO_STAGES.find((s) => s.types);
    expect(typing).toBeTruthy();
    expect(typing.types).toContain("@");
  });
});
