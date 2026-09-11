import { describe, it, expect } from "vitest";
import { appendToTrail, trailAsSteps } from "../useThinkingTrail";

/**
 * The list behind the caret on the thinking indicator.
 *
 * ⚠️ IT IS THE ONLY RECORD OF WHAT A TURN ACTUALLY DID. Every label Blot sends
 * used to overwrite the one before it, so a turn that read a landing page, pulled
 * a year of spend and priced a budget looked, at every moment, like a turn doing
 * one thing. Measured 2026-09-11: median turn 42s, worst 488s, none of it legible.
 */

/** Replay a run of labels the way the indicator receives them. */
const walk = (steps) =>
  steps.reduce((trail, [step, at]) => appendToTrail(trail, step, at), []);

describe("the trail of what a turn has been through", () => {
  it("records each new label as its own step", () => {
    const trail = walk([
      ["Reading your numbers...", 1000],
      ["Loading your products...", 5000],
    ]);
    expect(trail.map((e) => e.label)).toEqual([
      "Reading your numbers...",
      "Loading your products...",
    ]);
  });

  /**
   * ⚠️ THE RESTING LABEL IS RE-SENT AFTER EVERY TOOL RESULT, so this is the case
   * that decides whether a six-tool turn reads as six steps or twelve. Repeats
   * arrive back to back whenever two tools run in a row.
   */
  it("treats the same label arriving again as the same work", () => {
    const trail = walk([
      ["Pricing your budget...", 1000],
      ["Pricing your budget...", 2000],
      ["Pricing your budget...", 3000],
    ]);
    expect(trail).toHaveLength(1);
    expect(trail[0].startedAt).toBe(1000);
  });

  /**
   * ⚠️ BUT COMING BACK TO IT IS A NEW STEP, and that distinction is the whole
   * shape of a turn. Blot prices a budget, goes to read the catalogue, comes back
   * to pricing — three stretches of work, not one interrupted one.
   */
  it("starts a new step when an earlier label comes back around", () => {
    const trail = walk([
      ["Pricing your budget...", 1000],
      ["Loading your products...", 3000],
      ["Pricing your budget...", 6000],
    ]);
    expect(trail.map((e) => e.label)).toEqual([
      "Pricing your budget...",
      "Loading your products...",
      "Pricing your budget...",
    ]);
  });

  it("closes the previous step at the moment the next one starts", () => {
    const trail = walk([
      ["Reading your numbers...", 1000],
      ["Designing your ad...", 4000],
    ]);
    expect(trail[0].endedAt).toBe(4000);
    expect(trail[1].endedAt).toBeNull();
  });

  /**
   * ⚠️ THE LABEL GOES NULL BETWEEN THE LAST TOOL AND THE FIRST WORD OF THE REPLY.
   * Appending that would put a blank row in the list; leaving the last step
   * running is the truth, because Blot is still working on it.
   */
  it("ignores the gap between the last step and the answer", () => {
    const trail = walk([
      ["Reading your numbers...", 1000],
      [null, 2000],
      ["", 2500],
    ]);
    expect(trail).toHaveLength(1);
    expect(trail[0].endedAt).toBeNull();
  });
});

describe("the trail drawn as checklist rows", () => {
  it("marks finished steps done and the last one active", () => {
    const { steps } = trailAsSteps(
      walk([
        ["Reading your numbers...", 1000],
        ["Designing your ad...", 4000],
      ]),
    );
    expect(steps.map((s) => s.status)).toEqual(["done", "active"]);
  });

  it("gives a finished step its duration and a running one only a start", () => {
    const { timings } = trailAsSteps(
      walk([
        ["Reading your numbers...", 1000],
        ["Designing your ad...", 4000],
      ]),
    );
    expect(timings[0].duration).toBe(3);
    expect(timings[1].duration).toBeUndefined();
    expect(timings[1].startedAt).toBe(4000);
  });

  // ⚠️ NEVER "0s" FOR WORK THAT HAPPENED. Sub-second is still a step that ran,
  // and a zero beside a ticked row reads as a row that did nothing.
  it("never reports a completed step as taking no time", () => {
    const { timings } = trailAsSteps(
      walk([
        ["Loading your brand kit...", 1000],
        ["Pricing your budget...", 1200],
      ]),
    );
    expect(timings[0].duration).toBe(1);
  });

  it("is empty before anything has happened", () => {
    expect(trailAsSteps([])).toEqual({ steps: [], timings: {} });
  });
});
