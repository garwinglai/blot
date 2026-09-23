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

/**
 * When the run FINISHED. 05:03 in Los Angeles, because a 7am agent starts at 5am: `hour` is the
 * deadline the owner picked and the run begins AGENT_LEAD_HOURS before it, so the instant a run
 * ends is just after 05:00 and not just after 07:00.
 */
const at = new Date("2026-09-21T12:03:00Z"); // 05:03 in Los Angeles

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
    // 05:03 today is past today's 05:00 start, so the next one is tomorrow — NOT 05:00 today,
    // which is in the past and would be re-claimed by the next sweep five minutes later.
    expect(patch.next_run_at).toBe("2026-09-22T12:00:00.000Z");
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
