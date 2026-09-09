import { describe, it, expect, vi } from "vitest";
import { startImageProgress, clearImageProgress, claimBatchRow } from "../imageProgress";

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
      p.next();
      p.append("later");
      p.finish();
      p.clear();
      clearImageProgress(null);
    }).not.toThrow();
  });
});

/**
 * A checklist is driven from more than one layer now — generateAdImage opens it for the
 * art direction, renderCreativeChecked adds the inspection and, only when one is needed,
 * the redraw. `next` saves each layer tracking an index it does not own, and `append`
 * is what lets a step exist only once it has been decided.
 */
describe("a list that grows while it runs", () => {
  const labels = (c, i) => c.events()[i].steps.map((s) => s.label);
  const statuses = (c, i) => c.events()[i].steps.map((s) => s.status);

  it("steps forward one row at a time", () => {
    const c = ctx();
    const p = startImageProgress(c, LABELS);
    p.next();
    expect(statuses(c, 1)).toEqual(["done", "active"]);
  });

  it("adds a row as PENDING, so appending is not the same as starting it", () => {
    const c = ctx();
    const p = startImageProgress(c, ["Drawing your ad"]);
    p.append("Drawing it again");
    expect(labels(c, 1)).toEqual(["Drawing your ad", "Drawing it again"]);
    expect(statuses(c, 1)).toEqual(["active", "pending"]);
  });

  it("hands back the new row's index, so the caller can move onto it", () => {
    const c = ctx();
    const p = startImageProgress(c, ["Drawing your ad"]);
    p.advance(p.append("Checking it over"));
    expect(statuses(c, 2)).toEqual(["done", "active"]);
  });

  it("finishes everything, including rows added after it started", () => {
    const c = ctx();
    const p = startImageProgress(c, ["Drawing your ad"]);
    p.advance(p.append("Checking it over"));
    p.advance(p.append("Drawing it again"));
    p.finish();
    expect(statuses(c, 5)).toEqual(["done", "done", "done"]);
  });

  // ⚠️ ONE runId FOR THE WHOLE JOB. A second list under a new runId restarts the
  // client's per-row clocks, which is exactly what made a reroll look like a race.
  it("keeps the same runId as it grows, so no clock restarts", () => {
    const c = ctx();
    const p = startImageProgress(c, ["Drawing your ad"]);
    p.advance(p.append("Checking it over"));
    const ids = new Set(c.events().flatMap((e) => e.steps.map((s) => s.runId)));
    expect(ids.size).toBe(1);
  });
});

/**
 * ⚠️ "GENERATE ALL FIVE" IS FIVE TOOL CALLS IN ONE STEP, and each one used to start
 * its own two-row checklist into the single slot the client renders. The owner watched
 * "Designing your ad image" restart from zero over and over, with no way to tell that
 * more than one ad was running or how many were left.
 *
 * One list, one row per ad, held on the turn's shared tool context.
 */
describe("claimBatchRow", () => {
  const labels = (c, i) => c.events()[i].steps.map((s) => s.label);
  const statuses = (c, i) => c.events()[i].steps.map((s) => s.status);

  it("puts every ad on the board at once, numbered", () => {
    const c = ctx();
    claimBatchRow(c, 3).start();
    expect(labels(c, 0)).toEqual([
      "Designing ad 1 of 3",
      "Designing ad 2 of 3",
      "Designing ad 3 of 3",
    ]);
    expect(statuses(c, 0)).toEqual(["active", "pending", "pending"]);
  });

  it("gives each call in the batch its own row instead of replacing the list", () => {
    const c = ctx();
    const a = claimBatchRow(c, 3);
    const b = claimBatchRow(c, 3);
    a.start();
    b.start();
    a.done();
    expect(statuses(c, 2)).toEqual(["done", "active", "pending"]);
  });

  // The model may fire all N at once, so two rows spinning together is the normal
  // case, not an error state. useStepTimings keeps a clock per row.
  it("lets several rows run at the same time", () => {
    const c = ctx();
    claimBatchRow(c, 2).start();
    claimBatchRow(c, 2).start();
    expect(statuses(c, 1)).toEqual(["active", "active"]);
  });

  it("shares one runId across the batch so the clocks don't restart per ad", () => {
    const c = ctx();
    claimBatchRow(c, 2).start();
    claimBatchRow(c, 2).start();
    const ids = new Set(c.events().flatMap((e) => e.steps.map((s) => s.runId)));
    expect(ids.size).toBe(1);
  });

  // ⚠️ ONE AD'S FAILURE IS NOT THE BATCH'S. A check beside an ad that never rendered
  // is a lie; clearing the list erases the ones that did.
  it("says which ad failed and keeps the rest of the list", () => {
    const c = ctx();
    const a = claimBatchRow(c, 2);
    const b = claimBatchRow(c, 2);
    a.start();
    b.start();
    a.fail();
    b.done();
    expect(labels(c, 3)).toEqual(["Designing ad 1 of 2 — didn't render", "Designing ad 2 of 2"]);
    expect(statuses(c, 3)).toEqual(["done", "done"]);
  });

  it("starts a fresh list when the turn asks for a second batch", () => {
    const c = ctx();
    claimBatchRow(c, 2).start();
    claimBatchRow(c, 2).start();
    claimBatchRow(c, 3).start();
    const first = c.events()[0].steps[0].runId;
    const third = c.events()[2].steps[0].runId;
    expect(third).not.toBe(first);
    expect(labels(c, 2)).toHaveLength(3);
  });

  // A single ad keeps the two-row "Designing / Saving" checklist it has always had.
  it("is not a batch below two", () => {
    const c = ctx();
    expect(claimBatchRow(c, 1)).toBeNull();
    expect(claimBatchRow(c, 0)).toBeNull();
    expect(claimBatchRow(c, 2.5)).toBeNull();
    expect(claimBatchRow(c, undefined)).toBeNull();
    expect(c.events()).toHaveLength(0);
  });

  it("is a no-op for callers with no SSE channel", () => {
    expect(() => {
      const row = claimBatchRow({}, 2);
      row.start();
      row.done();
      row.fail();
    }).not.toThrow();
    expect(claimBatchRow(null, 2)).toBeNull();
  });
});
