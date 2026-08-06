import { describe, it, expect, vi } from "vitest";
import { startImageProgress, clearImageProgress } from "../imageProgress";

const LABELS = ["Designing your ad image", "Saving it to your library"];

function ctx() {
  const emitSSE = vi.fn();
  return { emitSSE, events: () => emitSSE.mock.calls.map((c) => c[0]) };
}

describe("startImageProgress", () => {
  it("opens with the first step active and the rest pending", () => {
    const c = ctx();
    startImageProgress(c, LABELS);
    expect(c.events()).toHaveLength(1);
    expect(c.events()[0].type).toBe("pipeline_plan");
    expect(c.events()[0].steps.map((s) => s.status)).toEqual(["active", "pending"]);
    expect(c.events()[0].steps.map((s) => s.label)).toEqual(LABELS);
  });

  it("marks earlier steps done as it advances, and all done on finish", () => {
    const c = ctx();
    const p = startImageProgress(c, LABELS);
    p.advance(1);
    p.finish();
    expect(c.events()[1].steps.map((s) => s.status)).toEqual(["done", "active"]);
    expect(c.events()[2].steps.map((s) => s.status)).toEqual(["done", "done"]);
  });

  it("clears the checklist on failure", () => {
    const c = ctx();
    startImageProgress(c, LABELS).clear();
    expect(c.events()[1]).toEqual({ type: "pipeline_plan", steps: [] });
  });

  it("stamps one runId across a run, and a different one per run", () => {
    const c = ctx();
    const first = startImageProgress(c, LABELS);
    first.finish();
    startImageProgress(c, LABELS);
    const [open, done, secondOpen] = c.events();
    expect(open.steps[0].runId).toBe(done.steps[0].runId);
    expect(open.steps[0].runId).toBe(open.steps[1].runId);
    expect(secondOpen.steps[0].runId).not.toBe(open.steps[0].runId);
  });

  it("is a no-op for callers with no SSE channel (background jobs)", () => {
    const p = startImageProgress({}, LABELS);
    expect(() => {
      p.advance(1);
      p.finish();
      p.clear();
      clearImageProgress(null);
    }).not.toThrow();
  });
});
