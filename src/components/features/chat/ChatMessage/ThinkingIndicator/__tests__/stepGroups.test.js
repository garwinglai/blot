import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { groupSteps, parallelLabel } from "../stepGroups";
import PipelineProgress from "../PipelineProgress";

const row = (label, status, group) => ({ label, status, ...(group ? { group } : {}) });

/** ⚠️ Owner call 2026-09-29: work that runs at the same time is shown as one batch. */
describe("groupSteps", () => {
  it("gathers consecutive rows of one group, keeping each row's index", () => {
    const segs = groupSteps([row("Brand", "done"), row("Sale", "active", "benchmarks"), row("Lead", "active", "benchmarks"), row("Priced", "done")]);
    expect(segs.map((s) => s.group)).toEqual([null, "benchmarks", null]);
    expect(segs[1].items.map((i) => i.idx)).toEqual([1, 2]);
  });

  it("leaves a group of one as a plain row", () => {
    expect(groupSteps([row("Sale", "active", "benchmarks"), row("Brand", "done")]).every((s) => s.group === null)).toBe(true);
  });

  it("says running while any is going, ran once all are done", () => {
    expect(parallelLabel([{ ps: row("a", "active") }, { ps: row("b", "done") }])).toBe("Running 2 in parallel");
    expect(parallelLabel([{ ps: row("a", "done") }, { ps: row("b", "done") }])).toBe("Ran 2 in parallel");
  });
});

describe("the checklist", () => {
  it("labels the batch and draws each of its rows", () => {
    const html = renderToStaticMarkup(createElement(PipelineProgress, {
      pipelineSteps: [row("Looking up a sale", "active", "benchmarks"), row("Looking up a lead", "active", "benchmarks")],
      timings: {},
    }));
    expect(html).toContain("Running 2 in parallel");
    expect(html).toContain("Looking up a sale");
    expect(html).toContain("Looking up a lead");
  });
});
