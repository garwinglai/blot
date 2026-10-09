import { describe, it, expect } from "vitest";
import { tutorialEvents } from "../tutorialEvents";

const T = (min) => new Date(Date.parse("2026-10-08T10:00:00.000Z") + min * 60000).toISOString();
const base = { started_at: T(0), mode: null, tasks_started: {}, tasks_skipped: {}, tasks_finished_at: {} };

describe("tutorial measurement", () => {
  it("logs the intro choice with how long it took", () => {
    const [e] = tutorialEvents(base, { ...base, mode: "tutorial", mode_at: T(1.5) });
    expect(e.eventType).toBe("tutorial.mode");
    expect(e.context).toEqual({ mode: "tutorial", minutes: 1.5 });
  });

  it("logs a finished task with minutes since the tutorial and since the task began", () => {
    const before = { ...base, mode: "tutorial", tasks_started: { ad: T(2) } };
    const [e] = tutorialEvents(before, { ...before, tasks_finished_at: { ad: T(7) } });
    expect(e).toMatchObject({ eventType: "tutorial.task_finished", context: { task: "ad", minutes: 7, task_minutes: 5 } });
  });

  it("logs nothing when nothing changed, so repeat saves do not double count", () => {
    const p = { ...base, mode: "tutorial", tasks_started: { ad: T(2) }, tasks_finished_at: { ad: T(7) } };
    expect(tutorialEvents(p, { ...p })).toEqual([]);
  });

  it("logs skips, the hidden checklist and the finish", () => {
    const after = { ...base, mode: "skipped", mode_at: T(1), tasks_skipped: { analysis: T(3) }, checklist_dismissed_at: T(4), completed_at: T(20) };
    expect(tutorialEvents(base, after).map((e) => e.eventType)).toEqual([
      "tutorial.mode", "tutorial.task_skipped", "tutorial.checklist_hidden", "tutorial.completed",
    ]);
  });
});
