/**
 * The bug this locks down: after an image generation finished, its completed
 * checklist stayed on screen for the whole of Blot's written reply. The user saw
 * "Designing your ad image ✓ / Saving your image ✓" sitting under a finished
 * answer, which reads as work still running next to the result it produced.
 *
 * Cause: the tool marks every row done and leaves the list up (it cannot know
 * when the turn ends), and the only thing that cleared it was `onDone`, which
 * fires after the entire reply has streamed. ChatHistory renders the thinking
 * row whenever `pipelineSteps.length > 0`, EVEN while text is streaming, so the
 * gap between "tool finished" and "reply finished" was fully visible.
 */

import { describe, it, expect } from "vitest";
import {
  isPipelineFinished,
  pipelineStepsWhileTalking,
  FINISHED_PIPELINE_DWELL_MS,
} from "../pipelineVisibility";

const done = (label) => ({ label, status: "done" });
const active = (label) => ({ label, status: "active" });
const pending = (label) => ({ label, status: "pending" });

describe("isPipelineFinished", () => {
  it("is true when every row is done", () => {
    expect(isPipelineFinished([done("Designing"), done("Saving")])).toBe(true);
  });

  it("is false while a row is still active", () => {
    expect(isPipelineFinished([done("Designing"), active("Saving")])).toBe(false);
  });

  it("is false when a row is still pending", () => {
    expect(isPipelineFinished([active("Designing"), pending("Saving")])).toBe(false);
  });

  it("is false for an empty list, so nothing is 'finished' before it starts", () => {
    expect(isPipelineFinished([])).toBe(false);
  });

  it("tolerates junk instead of throwing mid-stream", () => {
    expect(isPipelineFinished(null)).toBe(false);
    expect(isPipelineFinished(undefined)).toBe(false);
    expect(isPipelineFinished([null])).toBe(false);
    expect(isPipelineFinished([{}])).toBe(false);
  });
});

describe("pipelineStepsWhileTalking", () => {
  it("drops a finished checklist the moment Blot starts talking", () => {
    expect(pipelineStepsWhileTalking([done("Designing"), done("Saving")])).toEqual([]);
  });

  it("keeps a checklist that still has work in flight", () => {
    const steps = [done("Designing"), active("Saving")];
    expect(pipelineStepsWhileTalking(steps)).toBe(steps);
  });

  it("returns the same reference when nothing changes, so no wasted render", () => {
    const steps = [active("Designing")];
    expect(pipelineStepsWhileTalking(steps)).toBe(steps);
    const empty = [];
    expect(pipelineStepsWhileTalking(empty)).toBe(empty);
  });

  it("matches the real two-step image tool sequence", () => {
    // startImageProgress(ctx, ["Designing your ad image", "Saving your image"])
    const labels = ["Designing your ad image", "Saving your image"];
    const emit = (activeIdx) =>
      labels.map((label, i) => ({
        label,
        status: i < activeIdx ? "done" : i === activeIdx ? "active" : "pending",
      }));

    // emit(0) at start, advance(1) after the render, finish() → emit(2)
    expect(pipelineStepsWhileTalking(emit(0))).not.toEqual([]);
    expect(pipelineStepsWhileTalking(emit(1))).not.toEqual([]);
    expect(pipelineStepsWhileTalking(emit(labels.length))).toEqual([]);
  });
});

/**
 * ⚠️ THE REAL SHAPE OF A GENERATING TURN, which is what the first-chunk-only
 * dismissal missed. Blot talks BEFORE the tool runs ("five variations coming now"),
 * so by the time the checklist exists the turn's first chunk is long gone. Replayed
 * here as the sequence of onChunk calls a turn actually makes.
 */
describe("a turn that talks, generates, then talks again", () => {
  const stepsAt = (n) => Array.from({ length: 2 }, (_, i) => ({
    label: `row ${i}`,
    status: i < n ? "done" : i === n ? "active" : "pending",
  }));

  it("clears the checklist on the chunk that follows it, not only the first", () => {
    // Chunk 1: "Five variations coming now." Nothing on the board yet.
    let steps = pipelineStepsWhileTalking([]);
    expect(steps).toEqual([]);

    // The tool runs and finishes. A first-chunk-only rule never looks again.
    steps = stepsAt(2);

    // Chunk 2: the rest of the reply. THIS is where it has to go.
    expect(pipelineStepsWhileTalking(steps)).toEqual([]);
  });

  it("leaves a live checklist alone when text streams beside it", () => {
    // Both things are genuinely true at once — hiding live progress is the worse error.
    const live = stepsAt(1);
    expect(pipelineStepsWhileTalking(live)).toBe(live);
  });

  it("is idempotent, so calling it on every chunk of a long reply is free", () => {
    const finished = stepsAt(2);
    expect(pipelineStepsWhileTalking(finished)).toEqual([]);
    const cleared = [];
    // Once cleared, every later chunk returns the same empty reference — React
    // bails out of the re-render rather than churning on each token.
    expect(pipelineStepsWhileTalking(cleared)).toBe(cleared);
  });
});

/**
 * The second dismissal trigger, for the wait the first one cannot reach.
 *
 * ⚠️ A TOOL FINISHING IS NOT THE TURN FINISHING. After the tool result goes back, the
 * model still reads it, thinks, and only then emits a first token — commonly 5-15s on
 * a generating turn, and none of it crosses the wire. Tied to the first chunk alone,
 * dismissal left the owner watching ticked checkboxes under a header still claiming to
 * design an ad. Reported as a freeze, because that is what it looked like.
 */
describe("the hand-off after a checklist finishes", () => {
  const done = (n) => Array.from({ length: n }, (_, i) => ({ label: `row ${i}`, status: "done" }));

  it("only arms for a list that has actually finished", () => {
    expect(isPipelineFinished(done(2))).toBe(true);
    // A live row means the wait is real work, not a stare — leave it alone.
    expect(isPipelineFinished([...done(1), { label: "x", status: "active" }])).toBe(false);
  });

  /**
   * Both ends of this matter and they pull against each other. Too short and the
   * checkmarks vanish before they read as done, so the work looks like it never
   * happened. Too long and the dwell IS the freeze, just on a timer.
   */
  it("holds long enough to read as done, briefly enough not to become the wait", () => {
    expect(FINISHED_PIPELINE_DWELL_MS).toBeGreaterThanOrEqual(500);
    expect(FINISHED_PIPELINE_DWELL_MS).toBeLessThanOrEqual(1500);
  });

  // ⚠️ The two triggers must agree on WHICH lists they will drop, or a checklist
  // could be cleared by the timer that the chunk rule would have kept.
  it("drops exactly the lists the talking rule drops", () => {
    const cases = [done(1), done(3), [], [{ label: "x", status: "active" }], null];
    for (const steps of cases) {
      const clearedByTimer = isPipelineFinished(steps);
      const clearedByChunk = pipelineStepsWhileTalking(steps)?.length === 0
        && (steps?.length || 0) > 0;
      expect(clearedByTimer).toBe(clearedByChunk);
    }
  });
});
