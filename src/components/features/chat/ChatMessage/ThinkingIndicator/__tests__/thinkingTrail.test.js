import { describe, it, expect } from "vitest";
import { appendToTrail, trailAsSteps } from "../useThinkingTrail";
import { turnRows } from "../useTurnList";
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

describe("one list for the whole turn", () => {
  const trail = walk([
    ["Reading your message...", 0],
    ["Researching your business...", 10500],
    ["Going over what's missing...", 20000],
  ]);
  const research = {
    label: "Researching your business...",
    steps: [{ label: "Read 28 days of pixel events", status: "done" }, { label: "Found 2 past ad sets", status: "done" }],
    timings: { 0: { durationMs: 60 }, 1: { durationMs: 9300 } },
  };

  // Pins: the finished research rows stay where "Researching your business" was, and the next step follows them.
  it("puts a checklist's rows in the place of the step that ran it, then carries on", () => {
    const { steps, timings } = turnRows(trail, [research]);
    expect(steps.map((s) => s.label)).toEqual(["Reading your message...", "Read 28 days of pixel events", "Found 2 past ad sets", "Going over what's missing..."]);
    expect(steps.map((s) => s.status)).toEqual(["done", "done", "done", "active"]);
    expect(formatStepTime(timings[0].durationMs)).toBe("10s");
    expect(formatStepTime(timings[1].durationMs)).toBe("<1s");
    expect(formatStepTime(timings[2].durationMs)).toBe("9s");
    expect(timings[3].startedAt).toBe(20000);
  });

  it("keeps a checklist whose step never showed, after everything else", () => {
    const { steps } = turnRows(walk([["Reading your message...", 0]]), [{ label: null, steps: [{ label: "Drawing your ad", status: "active" }], timings: {} }]);
    expect(steps.map((s) => s.label)).toEqual(["Reading your message...", "Drawing your ad"]);
  });
});
