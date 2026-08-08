import { describe, it, expect, beforeEach, vi } from "vitest";
import { isSnoozeElapsed, recordDismissal, SNOOZE_DAYS } from "../challengeSnooze";

const DAY = 86400000;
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

  it("goes quiet for 3 days after the first close, then returns", () => {
    recordDismissal(T0);
    expect(isSnoozeElapsed(T0 + 2 * DAY)).toBe(false);
    expect(isSnoozeElapsed(T0 + 3 * DAY)).toBe(true);
  });

  it("backs off further each time instead of looping", () => {
    recordDismissal(T0);
    const second = T0 + 3 * DAY;
    recordDismissal(second);
    // Still 3 days would be a loop; the second close buys 7.
    expect(isSnoozeElapsed(second + 3 * DAY)).toBe(false);
    expect(isSnoozeElapsed(second + 7 * DAY)).toBe(true);
  });

  it("stops for good once they've said no enough times", () => {
    let now = T0;
    for (const days of SNOOZE_DAYS) {
      recordDismissal(now);
      now += days * DAY;
    }
    expect(isSnoozeElapsed(now)).toBe(false);
    // Not just "not yet" — never, however long you wait.
    expect(isSnoozeElapsed(now + 365 * DAY)).toBe(false);
  });

  it("treats unreadable storage as never dismissed", () => {
    store["blot-challenge-snooze"] = "not json";
    expect(isSnoozeElapsed(T0)).toBe(true);
  });
});
