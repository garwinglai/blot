import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gradeCron, describeRun, fetchCronHealth } from "../cronHealth";
import { CRON_SCHEDULE } from "../schedule";

const NOW = Date.parse("2026-08-07T12:00:00Z");
const minsAgo = (m) => new Date(NOW - m * 60000).toISOString();

describe("gradeCron", () => {
  it("is healthy when it ran inside its grace window", () => {
    expect(gradeCron({ lastRun: { at: minsAgo(30), level: "info" }, graceMinutes: 60, now: NOW })).toBe("ok");
  });

  it("is LATE once it has been silent past its cadence — absence is the alarm", () => {
    expect(gradeCron({ lastRun: { at: minsAgo(90), level: "info" }, graceMinutes: 60, now: NOW })).toBe("late");
  });

  it("is failing when its last run errored", () => {
    expect(gradeCron({ lastRun: { at: minsAgo(10), level: "error" }, graceMinutes: 60, now: NOW })).toBe("failing");
  });

  it("reports LATE over failing — a job that stopped entirely is the bigger story", () => {
    expect(gradeCron({ lastRun: { at: minsAgo(999), level: "error" }, graceMinutes: 60, now: NOW })).toBe("late");
  });

  it("is 'unknown', never 'late', when it has never reported", () => {
    // A wall of false red on first deploy would train the team to ignore this page.
    expect(gradeCron({ lastRun: null, graceMinutes: 60, now: NOW })).toBe("unknown");
    expect(gradeCron({ lastRun: { at: "garbage" }, graceMinutes: 60, now: NOW })).toBe("unknown");
  });
});

describe("describeRun", () => {
  it("says an idle run is a real, healthy run", () => {
    const d = describeRun({ status: "ok", lastRun: { idle: true }, runs: 4, errorRuns: 0 });
    expect(d).toContain("nothing to do");
    expect(d).toContain("4 runs");
  });

  it("reports what a working run processed", () => {
    expect(describeRun({ status: "ok", lastRun: { processed: 5 }, runs: 1, errorRuns: 0 })).toBe("5 processed");
  });

  it("surfaces error runs alongside the count", () => {
    expect(describeRun({ status: "ok", lastRun: { processed: 5 }, runs: 3, errorRuns: 1 })).toContain("1 with errors");
  });

  it("does not pretend to know anything about a job that never reported", () => {
    expect(describeRun({ status: "unknown", lastRun: null, runs: 0, errorRuns: 0 })).toBe("No run recorded yet");
  });
});

describe("fetchCronHealth", () => {
  function mockClient(rows, { fail = false } = {}) {
    return {
      from: () => ({
        select: () => ({
          eq: () => ({
            gte: () => ({
              order: () => ({
                limit: () => (fail ? { data: null, error: { message: "boom" } } : { data: rows, error: null }),
              }),
            }),
          }),
        }),
      }),
    };
  }

  const heartbeat = (cron, minutes, extra = {}) => ({
    created_at: minsAgo(minutes),
    level: "info",
    message: `${cron} ok`,
    context: { cron, ...extra },
  });

  it("returns one entry per scheduled job, even with no heartbeats at all", async () => {
    const res = await fetchCronHealth(mockClient([]), NOW);
    expect(res.jobs).toHaveLength(CRON_SCHEDULE.length);
    expect(res.jobs.every((j) => j.status === "unknown")).toBe(true);
    expect(res.problems).toBe(0); // silence on day one is not a fleet outage
  });

  it("grades each job from its newest heartbeat", async () => {
    const res = await fetchCronHealth(
      mockClient([
        heartbeat("sync-ad-review", 60, { processed: 5 }),
        heartbeat("sync-ad-review", 600, { processed: 4 }), // older, ignored for status, still counted in 24h
        heartbeat("resume-creative-builds", 400, { idle: true }), // grace is 60m → late
      ]),
      NOW,
    );
    const byPath = Object.fromEntries(res.jobs.map((j) => [j.path, j]));
    expect(byPath["sync-ad-review"].status).toBe("ok");
    expect(byPath["sync-ad-review"].runs24h).toBe(2);
    expect(byPath["resume-creative-builds"].status).toBe("late");
    expect(res.problems).toBe(1);
  });

  it("still renders every job when the heartbeat read fails", async () => {
    // The health page going down would itself look like an outage.
    const res = await fetchCronHealth(mockClient(null, { fail: true }), NOW);
    expect(res.jobs).toHaveLength(CRON_SCHEDULE.length);
    expect(res.healthy).toBe(0);
  });

  it("matches vercel.json exactly, in both directions", () => {
    // The original version of this test was a HAND-WRITTEN list, which is the same
    // mistake the admin page made: it silently omitted grant-credit-cycles, and by
    // the 2026-09 cleanup it had drifted again (three crons in vercel.json were
    // never listed here). So read the real file instead of describing it.
    //
    // Both directions matter. A cron in vercel.json but not in CRON_SCHEDULE runs
    // unwatched; a cron in CRON_SCHEDULE but not in vercel.json shows on the health
    // page as permanently silent, and a signal that is always red gets ignored.
    const vercelConfig = JSON.parse(
      readFileSync(join(process.cwd(), "vercel.json"), "utf8"),
    );
    const deployed = (vercelConfig.crons || []).map((c) => c.path.replace("/api/cron/", "")).sort();
    const watched = CRON_SCHEDULE.map((c) => c.path).sort();
    expect(watched).toEqual(deployed);
  });
});
