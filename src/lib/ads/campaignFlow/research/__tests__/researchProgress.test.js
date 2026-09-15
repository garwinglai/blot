import { describe, it, expect } from "vitest";
import { createResearchProgress } from "../researchProgress";

describe("the research checklist's times", () => {
  it("stamps each finished row with how long its own work took", () => {
    const events = [];
    let clock = 1000;
    const progress = createResearchProgress((e) => events.push(e), { now: () => clock });
    progress.start("pixel", "Reading what your pixel recorded");
    progress.start("past", "Pulling past campaigns");
    clock = 1060;
    progress.done("pixel", "Read 28 days of pixel events");
    clock = 10300;
    progress.done("past", "Found 2 past ad sets");

    expect(events.at(-1).steps.map(({ label, status, ms }) => [label, status, ms])).toEqual([
      ["Read 28 days of pixel events", "done", 60],
      ["Found 2 past ad sets", "done", 9300],
    ]);
    expect(events[1].steps[1]).not.toHaveProperty("ms");
    expect(progress.rows()[0]).toEqual({ label: "Read 28 days of pixel events", status: "done", ms: 60 });
  });
});
