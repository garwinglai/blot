/**
 * The scheduler's whole correctness lives in this function, so these tests are the
 * real spec: every other piece just compares `next_run_at` to `now()`.
 *
 * The cases that matter are the ones a naive "add 24 hours" implementation gets
 * wrong — DST in both directions, a month too short for the chosen day, and the
 * boundary where a run has just finished.
 *
 * ⚠️ READ EVERY EXPECTATION AS "TWO HOURS BEFORE THE HOUR IN THE SCHEDULE". `hour` is the
 * DEADLINE the owner picked and `nextRunAt` returns when the work STARTS, which is
 * AGENT_LEAD_HOURS earlier, because a report takes minutes and the sweep is a queue. So a
 * `daily7` schedule runs at 05:00 local, and 05:00 is the right answer everywhere below.
 */
import { describe, it, expect } from "vitest";
import { nextRunAt, advanceAfterRun } from "../nextRunAt";
import { zoneOffsetMs, localDateIn, isValidTimeZone } from "../zone";
import { AGENT_LEAD_HOURS } from "../agentDefaults";

const LA = "America/Los_Angeles";
const NY = "America/New_York";
const TOKYO = "Asia/Tokyo";

/**
 * What a UTC instant reads as on the wall in a zone — how a human would check.
 *
 * ⚠️ MIDNIGHT IS FOLDED TO 00, BECAUSE `hour12: false` RENDERS IT AS "24" HERE. The same quirk
 * `zone.js` guards with `% 24`, and it surfaced the first time a run landed before 1am: the code
 * was right and this helper reported "2026-03-08 24:30", which is not a time anyone writes.
 * Folding it here rather than expecting "24:30" in a test keeps the assertions readable.
 */
function wallClock(instant, timeZone) {
  const text = new Intl.DateTimeFormat("en-CA", {
    timeZone, hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).format(instant).replace(", ", " ");
  return text.replace(/ 24:/, " 00:");
}

const daily7 = { cadence: "daily", hour: 7, minute: 0, timezone: LA };

describe("nextRunAt — daily", () => {
  it("starts two hours before the 7am deadline, today, when the day is still young", () => {
    const from = new Date("2026-01-15T06:00:00Z"); // 10pm Jan 14 in LA
    expect(wallClock(nextRunAt(daily7, from), LA)).toBe("2026-01-15 05:00");
  });

  it("rolls to tomorrow once the run time has passed", () => {
    const from = new Date("2026-01-15T16:00:00Z"); // 8am Jan 15 in LA
    expect(wallClock(nextRunAt(daily7, from), LA)).toBe("2026-01-16 05:00");
  });

  it("is strictly after `from`, never equal to it", () => {
    // A schedule that just fired must not be claimable again on the next sweep. The boundary
    // is the RUN instant, so that is what `from` is here.
    const exactlyTheRun = new Date("2026-01-15T13:00:00Z"); // 5:00am Jan 15 in LA
    const next = nextRunAt(daily7, exactlyTheRun);
    expect(next.getTime()).toBeGreaterThan(exactlyTheRun.getTime());
    expect(wallClock(next, LA)).toBe("2026-01-16 05:00");
  });

  /**
   * ⚠️ THE DEADLINE BEING AHEAD IS NOT ENOUGH. At 06:00 local the 07:00 deadline has not
   * passed, but its 05:00 run has — and returning that instant would have the sweeper claim it
   * on its very next pass and deliver a report an hour before it was asked for. The comparison
   * is against the run for exactly this case.
   */
  it("skips today when the deadline is still ahead but the run has gone", () => {
    const from = new Date("2026-01-15T14:00:00Z"); // 6:00am Jan 15 in LA, deadline still an hour off
    expect(wallClock(nextRunAt(daily7, from), LA)).toBe("2026-01-16 05:00");
  });

  it("honours the half hour", () => {
    const from = new Date("2026-01-15T06:00:00Z");
    expect(wallClock(nextRunAt({ ...daily7, minute: 30 }, from), LA)).toBe("2026-01-15 05:30");
  });

  it("puts the run exactly AGENT_LEAD_HOURS before the deadline", () => {
    // Pinned against the constant rather than a literal, so changing the lead moves the code
    // and this test together instead of leaving one of them lying.
    const from = new Date("2026-01-15T06:00:00Z");
    const run = nextRunAt(daily7, from);
    const deadline = new Date("2026-01-15T15:00:00Z"); // 07:00 LA in January
    expect(deadline.getTime() - run.getTime()).toBe(AGENT_LEAD_HOURS * 3600 * 1000);
  });
});

describe("nextRunAt — DST, where schedulers usually break", () => {
  // LA springs forward 2026-03-08 and falls back 2026-11-01.
  it("keeps the 5am run at 5am across spring forward", () => {
    const before = new Date("2026-03-07T20:00:00Z"); // Mar 7, noon LA
    const first = nextRunAt(daily7, before);
    expect(wallClock(first, LA)).toBe("2026-03-08 05:00");
    // The UTC instant MOVED by an hour, which is exactly the point: the wall clock
    // is what the owner chose, and holding the UTC time fixed is the bug.
    expect(first.toISOString()).toBe("2026-03-08T12:00:00.000Z");
    expect(nextRunAt(daily7, new Date("2026-03-06T20:00:00Z")).toISOString())
      .toBe("2026-03-07T13:00:00.000Z");
  });

  it("keeps the 5am run at 5am across fall back", () => {
    const first = nextRunAt(daily7, new Date("2026-11-01T02:00:00Z"));
    expect(wallClock(first, LA)).toBe("2026-11-01 05:00");
    expect(first.toISOString()).toBe("2026-11-01T13:00:00.000Z"); // back to UTC-8
  });

  it("does not drop a run when the chosen time does not exist that day", () => {
    // 2:30am never happens in LA on Mar 8. Arriving an hour late once a year beats
    // silently skipping someone's report.
    const at230 = { cadence: "daily", hour: 2, minute: 30, timezone: LA };
    const next = nextRunAt(at230, new Date("2026-03-08T08:00:00Z")); // Mar 8, 00:00 LA
    expect(next).not.toBeNull();
    // The DEADLINE shifts forward to 3:30 (the 2:30 that never happens), and the run is two
    // real hours before that — which lands at 00:30, on the other side of the gap.
    expect(wallClock(next, LA)).toBe("2026-03-08 00:30");
  });
});

describe("nextRunAt — weekly", () => {
  const tuesday7 = { cadence: "weekly", weekday: 2, hour: 7, minute: 0, timezone: LA };

  it("finds the next matching weekday", () => {
    // Thu Jan 15 2026 → Tue Jan 20.
    expect(wallClock(nextRunAt(tuesday7, new Date("2026-01-15T20:00:00Z")), LA)).toBe("2026-01-20 05:00");
  });

  it("uses today when today is the day and the hour has not passed", () => {
    expect(wallClock(nextRunAt(tuesday7, new Date("2026-01-20T06:00:00Z")), LA)).toBe("2026-01-20 05:00");
  });

  it("jumps a full week when today is the day but the hour has gone", () => {
    expect(wallClock(nextRunAt(tuesday7, new Date("2026-01-20T18:00:00Z")), LA)).toBe("2026-01-27 05:00");
  });
});

describe("nextRunAt — monthly", () => {
  const first7 = { cadence: "monthly", dayOfMonth: 1, hour: 7, minute: 0, timezone: LA };

  it("finds the next occurrence of the chosen day", () => {
    expect(wallClock(nextRunAt(first7, new Date("2026-01-15T20:00:00Z")), LA)).toBe("2026-02-01 05:00");
  });

  it("crosses a year boundary", () => {
    expect(wallClock(nextRunAt(first7, new Date("2026-12-15T20:00:00Z")), LA)).toBe("2027-01-01 05:00");
  });

  it("handles the 28th in February, including a leap year", () => {
    const day28 = { ...first7, dayOfMonth: 28 };
    expect(wallClock(nextRunAt(day28, new Date("2026-02-01T20:00:00Z")), LA)).toBe("2026-02-28 05:00");
    expect(wallClock(nextRunAt(day28, new Date("2028-02-01T20:00:00Z")), LA)).toBe("2028-02-28 05:00");
  });
});

describe("nextRunAt — zones other than the server's", () => {
  it("resolves a Tokyo morning to the previous UTC evening", () => {
    // Midnight UTC is already 9am in Tokyo, so 7am today has gone: the next run is
    // tomorrow morning there, which is TONIGHT in UTC. A server reasoning in its own
    // zone would have sent this report a day late.
    const tokyo7 = { cadence: "daily", hour: 7, minute: 0, timezone: TOKYO };
    const next = nextRunAt(tokyo7, new Date("2026-01-15T00:00:00Z"));
    expect(wallClock(next, TOKYO)).toBe("2026-01-16 05:00");
    expect(next.toISOString()).toBe("2026-01-15T20:00:00.000Z");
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
    // Started 05:00 for an 07:00 deadline, analysis finished 05:03. Re-deriving from the due
    // time would return 05:00 today — already past, so the sweeper would claim it again.
    const finishedAt = new Date("2026-01-15T13:03:00Z");
    const next = advanceAfterRun(daily7, finishedAt);
    expect(wallClock(next, LA)).toBe("2026-01-16 05:00");
  });

  it("resumes on the next real occurrence after a long pause, not a backlog", () => {
    const next = advanceAfterRun(daily7, new Date("2026-04-20T18:00:00Z"));
    expect(wallClock(next, LA)).toBe("2026-04-21 05:00");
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
