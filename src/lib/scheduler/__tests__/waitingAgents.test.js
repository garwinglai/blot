/**
 * The two rules that decide how much bandwidth a waiting agent costs, and the one that decides
 * whether an owner keeps their monitoring. Both have a failure mode that is silent in prod: a
 * clock that never restarts expires an agent the owner just switched back on, and a check window
 * sized by feel turns three calls a day into twelve.
 */
import { describe, it, expect } from "vitest";
import { waitingSince, hasExpired, isDueForCheck, nudgeStage, CHECK_WINDOW_MS } from "../waitingAgents";
import { MAX_WAIT_DAYS } from "../agentDefaults";

const NOW = new Date("2026-09-23T05:50:00Z");
const ago = (days) => new Date(NOW.getTime() - days * 86400000).toISOString();

const DAILY_8AM = {
  cadence: "daily", weekday: null, day_of_month: null,
  hour: 8, minute: 0, timezone: "UTC",
};

describe("waitingSince", () => {
  it("takes the later stamp, so a plan that sat before being pushed starts its clock at the push", () => {
    const at = waitingSince({ updated_at: ago(30) }, { pushed_at: ago(2) });
    expect(at.toISOString()).toBe(ago(2));
  });

  it("takes the later stamp the other way round too", () => {
    const at = waitingSince({ updated_at: ago(1) }, { pushed_at: ago(40) });
    expect(at.toISOString()).toBe(ago(1));
  });

  it("is null when neither stamp can be read", () => {
    expect(waitingSince({}, {})).toBeNull();
  });
});

describe("hasExpired", () => {
  it("expires an agent that waited past the limit", () => {
    expect(hasExpired({ updated_at: ago(MAX_WAIT_DAYS + 1) }, { pushed_at: ago(MAX_WAIT_DAYS + 1) }, NOW)).toBe(true);
  });

  it("does not expire one still inside it", () => {
    expect(hasExpired({ updated_at: ago(MAX_WAIT_DAYS - 1) }, { pushed_at: ago(MAX_WAIT_DAYS - 1) }, NOW)).toBe(false);
  });

  /**
   * The regression this file exists for. Switching an expired agent back on re-parks it with a
   * fresh `updated_at`; reading only `pushed_at` would expire it again on the very next sweep and
   * the owner could never turn it on at all.
   */
  it("restarts the clock when the owner switches the agent back on", () => {
    expect(hasExpired({ updated_at: ago(1) }, { pushed_at: ago(90) }, NOW)).toBe(false);
  });

  it("never expires an agent it cannot date", () => {
    expect(hasExpired({ updated_at: null }, { pushed_at: null }, NOW)).toBe(false);
  });
});

describe("isDueForCheck", () => {
  it("is due inside the window before its own run", () => {
    // 8am deadline, two lead hours, so the run is 06:00 and now is ten minutes out.
    expect(isDueForCheck(DAILY_8AM, NOW)).toBe(true);
  });

  it("is not due while the run is further off than the window", () => {
    const early = new Date(NOW.getTime() - CHECK_WINDOW_MS * 2);
    expect(isDueForCheck(DAILY_8AM, early)).toBe(false);
  });

  it("is not due once this morning's run has gone by", () => {
    expect(isDueForCheck(DAILY_8AM, new Date("2026-09-23T06:30:00Z"))).toBe(false);
  });

  it("is not due when the cadence cannot be resolved", () => {
    expect(isDueForCheck({ ...DAILY_8AM, timezone: "Mars/Olympus" }, NOW)).toBe(false);
  });
});

describe("nudgeStage", () => {
  const at = (days) => [{ updated_at: ago(days) }, { pushed_at: ago(days) }, NOW];

  it("says nothing on the day of the push", () => {
    expect(nudgeStage(...at(0.5))).toBe(null);
  });

  it("reaches day 1, then day 7, and stays there", () => {
    expect(nudgeStage(...at(1.1))).toBe(1);
    expect(nudgeStage(...at(6.9))).toBe(1);
    expect(nudgeStage(...at(7.1))).toBe(7);
    expect(nudgeStage(...at(13))).toBe(7);
  });

  it("never nudges a wait it cannot date", () => {
    expect(nudgeStage({ updated_at: null }, { pushed_at: null }, NOW)).toBe(null);
  });
});
