/**
 * The scheduler's whole correctness lives in this function, so these tests are the
 * real spec: every other piece just compares `next_run_at` to `now()`.
 *
 * The cases that matter are the ones a naive "add 24 hours" implementation gets
 * wrong — DST in both directions, a month too short for the chosen day, and the
 * boundary where a run has just finished.
 */
import { describe, it, expect } from "vitest";
import { nextRunAt, advanceAfterRun } from "../nextRunAt";
import { zoneOffsetMs, localDateIn, isValidTimeZone } from "../zone";

const LA = "America/Los_Angeles";
const NY = "America/New_York";
const TOKYO = "Asia/Tokyo";

/** What a UTC instant reads as on the wall in a zone — how a human would check. */
function wallClock(instant, timeZone) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone, hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).format(instant).replace(", ", " ");
}

const daily7 = { cadence: "daily", hour: 7, minute: 0, timezone: LA };

describe("nextRunAt — daily", () => {
  it("lands on 7am local today when the day is still young", () => {
    const from = new Date("2026-01-15T06:00:00Z"); // 10pm Jan 14 in LA
    expect(wallClock(nextRunAt(daily7, from), LA)).toBe("2026-01-15 07:00");
  });

  it("rolls to tomorrow once 7am local has passed", () => {
    const from = new Date("2026-01-15T16:00:00Z"); // 8am Jan 15 in LA
    expect(wallClock(nextRunAt(daily7, from), LA)).toBe("2026-01-16 07:00");
  });

  it("is strictly after `from`, never equal to it", () => {
    // A schedule that just fired must not be claimable again on the next sweep.
    const exactly7 = new Date("2026-01-15T15:00:00Z"); // 7:00am Jan 15 in LA
    const next = nextRunAt(daily7, exactly7);
    expect(next.getTime()).toBeGreaterThan(exactly7.getTime());
    expect(wallClock(next, LA)).toBe("2026-01-16 07:00");
  });

  it("honours the half hour", () => {
    const from = new Date("2026-01-15T06:00:00Z");
    expect(wallClock(nextRunAt({ ...daily7, minute: 30 }, from), LA)).toBe("2026-01-15 07:30");
  });
});

describe("nextRunAt — DST, where schedulers usually break", () => {
  // LA springs forward 2026-03-08 and falls back 2026-11-01.
  it("keeps 7am at 7am across spring forward", () => {
    const before = new Date("2026-03-07T20:00:00Z"); // Mar 7, noon LA
    const first = nextRunAt(daily7, before);
    expect(wallClock(first, LA)).toBe("2026-03-08 07:00");
    // The UTC instant MOVED by an hour, which is exactly the point: the wall clock
    // is what the owner chose, and holding the UTC time fixed is the bug.
    expect(first.toISOString()).toBe("2026-03-08T14:00:00.000Z");
    expect(nextRunAt(daily7, new Date("2026-03-06T20:00:00Z")).toISOString())
      .toBe("2026-03-07T15:00:00.000Z");
  });

  it("keeps 7am at 7am across fall back", () => {
    const first = nextRunAt(daily7, new Date("2026-11-01T02:00:00Z"));
    expect(wallClock(first, LA)).toBe("2026-11-01 07:00");
    expect(first.toISOString()).toBe("2026-11-01T15:00:00.000Z"); // back to UTC-8
  });

  it("does not drop a run when the chosen time does not exist that day", () => {
    // 2:30am never happens in LA on Mar 8. Arriving an hour late once a year beats
    // silently skipping someone's report.
    const at230 = { cadence: "daily", hour: 2, minute: 30, timezone: LA };
    const next = nextRunAt(at230, new Date("2026-03-08T08:00:00Z")); // Mar 8, 00:00 LA
    expect(next).not.toBeNull();
    expect(wallClock(next, LA)).toBe("2026-03-08 03:30");
  });
});

describe("nextRunAt — weekly", () => {
  const tuesday7 = { cadence: "weekly", weekday: 2, hour: 7, minute: 0, timezone: LA };

  it("finds the next matching weekday", () => {
    // Thu Jan 15 2026 → Tue Jan 20.
    expect(wallClock(nextRunAt(tuesday7, new Date("2026-01-15T20:00:00Z")), LA)).toBe("2026-01-20 07:00");
  });

  it("uses today when today is the day and the hour has not passed", () => {
    expect(wallClock(nextRunAt(tuesday7, new Date("2026-01-20T06:00:00Z")), LA)).toBe("2026-01-20 07:00");
  });

  it("jumps a full week when today is the day but the hour has gone", () => {
    expect(wallClock(nextRunAt(tuesday7, new Date("2026-01-20T18:00:00Z")), LA)).toBe("2026-01-27 07:00");
  });
});

describe("nextRunAt — monthly", () => {
  const first7 = { cadence: "monthly", dayOfMonth: 1, hour: 7, minute: 0, timezone: LA };

  it("finds the next occurrence of the chosen day", () => {
    expect(wallClock(nextRunAt(first7, new Date("2026-01-15T20:00:00Z")), LA)).toBe("2026-02-01 07:00");
  });

  it("crosses a year boundary", () => {
    expect(wallClock(nextRunAt(first7, new Date("2026-12-15T20:00:00Z")), LA)).toBe("2027-01-01 07:00");
  });

  it("handles the 28th in February, including a leap year", () => {
    const day28 = { ...first7, dayOfMonth: 28 };
    expect(wallClock(nextRunAt(day28, new Date("2026-02-01T20:00:00Z")), LA)).toBe("2026-02-28 07:00");
    expect(wallClock(nextRunAt(day28, new Date("2028-02-01T20:00:00Z")), LA)).toBe("2028-02-28 07:00");
  });
});

describe("nextRunAt — zones other than the server's", () => {
  it("resolves a Tokyo morning to the previous UTC evening", () => {
    // Midnight UTC is already 9am in Tokyo, so 7am today has gone: the next run is
    // tomorrow morning there, which is TONIGHT in UTC. A server reasoning in its own
    // zone would have sent this report a day late.
    const tokyo7 = { cadence: "daily", hour: 7, minute: 0, timezone: TOKYO };
    const next = nextRunAt(tokyo7, new Date("2026-01-15T00:00:00Z"));
    expect(wallClock(next, TOKYO)).toBe("2026-01-16 07:00");
    expect(next.toISOString()).toBe("2026-01-15T22:00:00.000Z");
  });

  it("gives two owners in different zones two different instants", () => {
    const from = new Date("2026-01-15T00:00:00Z");
    const west = nextRunAt({ ...daily7 }, from);
    const east = nextRunAt({ ...daily7, timezone: NY }, from);
    expect(east.getTime()).toBeLessThan(west.getTime()); // New York gets there first
    expect(west.getTime() - east.getTime()).toBe(3 * 3600 * 1000);
  });
});

describe("nextRunAt — refuses what it cannot resolve", () => {
  it.each([
    ["an unknown cadence", { cadence: "fortnightly", hour: 7, minute: 0, timezone: LA }],
    ["weekly with no weekday", { cadence: "weekly", hour: 7, minute: 0, timezone: LA }],
    ["monthly with no day", { cadence: "monthly", hour: 7, minute: 0, timezone: LA }],
    ["no timezone", { cadence: "daily", hour: 7, minute: 0 }],
    ["a zone that does not exist", { cadence: "daily", hour: 7, minute: 0, timezone: "Mars/Olympus" }],
    ["nothing at all", null],
  ])("returns null for %s", (_label, schedule) => {
    expect(nextRunAt(schedule, new Date("2026-01-15T00:00:00Z"))).toBeNull();
  });
});

describe("advanceAfterRun", () => {
  it("measures from now, not from the run that was due", () => {
    // Due 07:00, analysis finished 07:03. Re-deriving from the due time would
    // return 07:00 today — already past, so the sweeper would claim it again.
    const finishedAt = new Date("2026-01-15T15:03:00Z");
    const next = advanceAfterRun(daily7, finishedAt);
    expect(wallClock(next, LA)).toBe("2026-01-16 07:00");
  });

  it("resumes on the next real occurrence after a long pause, not a backlog", () => {
    const next = advanceAfterRun(daily7, new Date("2026-04-20T18:00:00Z"));
    expect(wallClock(next, LA)).toBe("2026-04-21 07:00");
  });
});

describe("zone helpers", () => {
  it("reads a zone's offset including DST", () => {
    expect(zoneOffsetMs(LA, new Date("2026-01-15T12:00:00Z"))).toBe(-8 * 3600 * 1000);
    expect(zoneOffsetMs(LA, new Date("2026-07-15T12:00:00Z"))).toBe(-7 * 3600 * 1000);
  });

  it("reads the local calendar day, which can differ from the UTC one", () => {
    // 01:00 UTC on the 15th is still the 14th in Los Angeles.
    expect(localDateIn(LA, new Date("2026-01-15T01:00:00Z"))).toMatchObject({ year: 2026, month: 1, day: 14 });
  });

  it("validates timezones so a bad one is never stored", () => {
    expect(isValidTimeZone(LA)).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
    expect(isValidTimeZone(null)).toBe(false);
  });
});
