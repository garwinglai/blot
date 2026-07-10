import { describe, it, expect } from "vitest";
import { monitorWindowFor, outcomeReadyDays, MIN_SETTLE_DAYS, POST_SYNC_LAG_DAYS } from "../actionMonitorWindows";

describe("monitorWindowFor", () => {
  it("returns the per-action window, defaulting to 7", () => {
    expect(monitorWindowFor("scale")).toBe(7);
    expect(monitorWindowFor("pause")).toBe(3);
    expect(monitorWindowFor("something_new")).toBe(7);
  });
});

describe("outcomeReadyDays — the single 'ready to judge' definition", () => {
  it("floors every action at the attribution settle window + sync lag", () => {
    // pause's 3-day monitor window is floored up to the 7-day settle, + 1 day sync lag = 8.
    expect(outcomeReadyDays("pause")).toBe(MIN_SETTLE_DAYS + POST_SYNC_LAG_DAYS);
    expect(outcomeReadyDays("scale")).toBe(MIN_SETTLE_DAYS + POST_SYNC_LAG_DAYS);
  });

  it("never lets a move be judgeable before its outcome could be measured", () => {
    // The whole point: the analyzer's 'evaluated' and the sweep's verdict use this same value.
    expect(outcomeReadyDays("pause")).toBeGreaterThan(monitorWindowFor("pause"));
  });
});
