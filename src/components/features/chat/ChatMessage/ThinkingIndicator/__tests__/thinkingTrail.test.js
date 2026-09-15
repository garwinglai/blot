import { describe, it, expect } from "vitest";
import { appendToTrail, trailAsSteps, stepsBefore } from "../useThinkingTrail";
import { formatStepTime } from "../stepTime";

/**
 * The list behind the caret on the thinking indicator — the record of what a
 * turn actually did, since Blot's status label overwrites itself as tools run.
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

  // Pins: the resting label is re-sent after every tool result, so repeats
  // collapse into one step instead of one per repeat.
  it("treats the same label arriving again as the same work", () => {
    const trail = walk([
      ["Pricing your budget...", 1000],
      ["Pricing your budget...", 2000],
      ["Pricing your budget...", 3000],
    ]);
    expect(trail).toHaveLength(1);
    expect(trail[0].startedAt).toBe(1000);
  });

  // Pins: a label that comes back around after a different one starts a new
  // step, not a continuation of the earlier one.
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

  // Pins: a null/empty label (the gap before the reply's first word) doesn't
  // append a row; the last step stays open.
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
    expect(timings[0].durationMs).toBe(3000);
    expect(timings[1].durationMs).toBeUndefined();
    expect(timings[1].startedAt).toBe(4000);
  });

  // Pins: a sub-second step says it took under a second, never a rounded-up "1s" or "0s".
  it("says a quick step took under a second", () => {
    const { timings } = trailAsSteps(
      walk([
        ["Loading your brand kit...", 1000],
        ["Pricing your budget...", 1200],
      ]),
    );
    expect(formatStepTime(timings[0].durationMs)).toBe("<1s");
    expect(formatStepTime(9300)).toBe("9s");
    expect(formatStepTime(undefined)).toBeNull();
  });

  it("is empty before anything has happened", () => {
    expect(trailAsSteps([])).toEqual({ steps: [], timings: {} });
  });
});

describe("the steps a checklist came after", () => {
  // Pins: the research list shows the wait before it, so its times add up to the header's clock.
  it("keeps what came before the checklist's own label, and nothing after it", () => {
    const trail = walk([
      ["Reading your message...", 0],
      ["Researching your business...", 10500],
      ["Going over what's missing...", 20000],
    ]);
    expect(stepsBefore(trail, "Researching your business...").map((e) => e.label)).toEqual(["Reading your message..."]);
    expect(formatStepTime(trailAsSteps(stepsBefore(trail, "Researching your business...")).timings[0].durationMs)).toBe("11s");
  });

  it("adds nothing when the checklist started the turn or its label is unknown", () => {
    const trail = walk([["Designing your ad...", 0]]);
    expect(stepsBefore(trail, "Designing your ad...")).toEqual([]);
    expect(stepsBefore(trail, null)).toEqual([]);
  });
});
