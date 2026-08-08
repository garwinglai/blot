import { describe, it, expect, beforeEach, vi } from "vitest";
import { isSnoozeElapsed, recordDismissal, SNOOZE_HOURS } from "../challengeSnooze";

const HOUR = 3600000;
const T0 = 1_700_000_000_000; // fixed clock — the schedule is the thing under test

let store;
beforeEach(() => {
  store = {};
  vi.stubGlobal("localStorage", {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
  });
});

describe("challenge snooze", () => {
  it("shows the offer to someone who has never closed it", () => {
    expect(isSnoozeElapsed(T0)).toBe(true);
  });

  it("goes quiet for six hours after a close, then returns", () => {
    recordDismissal(T0);
    expect(isSnoozeElapsed(T0 + 5 * HOUR)).toBe(false);
    expect(isSnoozeElapsed(T0 + SNOOZE_HOURS * HOUR)).toBe(true);
  });

  it("waits the same six hours every time, however often they close it", () => {
    // No backoff on purpose: the eligibility window is what ends the offer, so a
    // dismissal cap here would be a second, invisible way to end the same thing.
    let now = T0;
    for (let i = 0; i < 5; i++) {
      recordDismissal(now);
      expect(isSnoozeElapsed(now + 5 * HOUR)).toBe(false);
      now += SNOOZE_HOURS * HOUR;
      expect(isSnoozeElapsed(now)).toBe(true);
    }
  });

  it("treats unreadable storage as never dismissed", () => {
    store["blot-challenge-snooze"] = "not a number";
    expect(isSnoozeElapsed(T0)).toBe(true);
  });
});
