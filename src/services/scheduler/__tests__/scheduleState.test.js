/**
 * Every run ends through one of these two writers, and the thing they must never
 * forget is the lease: a schedule that keeps `claimed_at` is claimed forever and
 * stops reporting without ever looking broken.
 */
import { describe, it, expect } from "vitest";
import { clearRun, completeRun } from "../scheduleState";

const schedule = {
  cadence: "daily",
  weekday: null,
  day_of_month: null,
  hour: 7,
  minute: 0,
  timezone: "America/Los_Angeles",
};

const at = new Date("2026-09-21T14:03:00Z"); // 07:03 in Los Angeles

describe("clearRun", () => {
  it("always releases the lease", () => {
    expect(clearRun({ status: "skipped", at }).claimed_at).toBeNull();
  });

  it("records the outcome and the time", () => {
    const patch = clearRun({ status: "failed", error: "Meta timed out", at });
    expect(patch.last_run_status).toBe("failed");
    expect(patch.last_error).toBe("Meta timed out");
    expect(patch.last_run_at).toBe(at.toISOString());
  });

  it("truncates a runaway error rather than storing a stack trace", () => {
    expect(clearRun({ status: "failed", error: "x".repeat(2000), at }).last_error).toHaveLength(500);
  });

  it("schedules nothing — the pause paths deliberately have no next run", () => {
    expect(clearRun({ status: "skipped", at })).not.toHaveProperty("next_run_at");
  });
});

describe("completeRun", () => {
  it("releases the lease and lines up tomorrow", () => {
    const patch = completeRun(schedule, { status: "ok", at });
    expect(patch.claimed_at).toBeNull();
    expect(patch.last_run_status).toBe("ok");
    // 07:03 today is past 07:00, so the next one is tomorrow — NOT 07:00 today,
    // which is in the past and would be re-claimed by the next sweep five minutes later.
    expect(patch.next_run_at).toBe("2026-09-22T14:00:00.000Z");
  });

  it("never returns a next run in the past", () => {
    const patch = completeRun(schedule, { status: "ok", at });
    expect(new Date(patch.next_run_at).getTime()).toBeGreaterThan(at.getTime());
  });

  it("goes quiet rather than retrying forever when the cadence can't resolve", () => {
    const broken = { ...schedule, timezone: "Mars/Olympus" };
    const patch = completeRun(broken, { status: "ok", at });
    expect(patch.next_run_at).toBeNull();
    expect(patch.claimed_at).toBeNull(); // still released
  });
});
