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
import { isPipelineFinished, pipelineStepsAfterFirstChunk } from "../pipelineVisibility";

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

describe("pipelineStepsAfterFirstChunk", () => {
  it("drops a finished checklist the moment Blot starts talking", () => {
    expect(pipelineStepsAfterFirstChunk([done("Designing"), done("Saving")])).toEqual([]);
  });

  it("keeps a checklist that still has work in flight", () => {
    const steps = [done("Designing"), active("Saving")];
    expect(pipelineStepsAfterFirstChunk(steps)).toBe(steps);
  });

  it("returns the same reference when nothing changes, so no wasted render", () => {
    const steps = [active("Designing")];
    expect(pipelineStepsAfterFirstChunk(steps)).toBe(steps);
    const empty = [];
    expect(pipelineStepsAfterFirstChunk(empty)).toBe(empty);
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
    expect(pipelineStepsAfterFirstChunk(emit(0))).not.toEqual([]);
    expect(pipelineStepsAfterFirstChunk(emit(1))).not.toEqual([]);
    expect(pipelineStepsAfterFirstChunk(emit(labels.length))).toEqual([]);
  });
});
