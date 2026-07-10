import { describe, it, expect } from "vitest";
import { resolveSyncWindow } from "../syncMetrics";

const NOW = new Date("2026-07-10T06:00:00Z"); // yesterday = 2026-07-09

describe("resolveSyncWindow", () => {
  it("first run (no prior data) backfills the last 30 days", () => {
    expect(resolveSyncWindow(null, NOW)).toEqual({ datePreset: "last_30d", firstRun: true });
  });

  it("caught-up account re-pulls the trailing 7-day attribution window", () => {
    // last synced = yesterday → still re-pull the settle window so late
    // conversions on days 2-7 of the attribution tail overwrite frozen rows.
    expect(resolveSyncWindow("2026-07-09", NOW)).toEqual({
      timeRange: { since: "2026-07-03", until: "2026-07-09" }, firstRun: false,
    });
  });

  it("a recent gap still re-pulls at least the full 7-day settle window", () => {
    // last synced within the settle window → window start, not the last synced day.
    expect(resolveSyncWindow("2026-07-06", NOW)).toEqual({
      timeRange: { since: "2026-07-03", until: "2026-07-09" }, firstRun: false,
    });
  });

  it("an older gap backfills from the last synced day through yesterday", () => {
    // last synced before the settle window → reach back to fill the whole gap.
    expect(resolveSyncWindow("2026-06-25", NOW)).toEqual({
      timeRange: { since: "2026-06-25", until: "2026-07-09" }, firstRun: false,
    });
  });

  it("caps a long outage at 30 days so it can't pull years of history", () => {
    const r = resolveSyncWindow("2025-01-01", NOW);
    expect(r.timeRange.until).toBe("2026-07-09");
    expect(r.timeRange.since).toBe("2026-06-10"); // 30 days before 2026-07-10
  });

  it("never returns since after until when the last synced date is already current", () => {
    const r = resolveSyncWindow("2026-07-15", NOW); // ahead of yesterday somehow
    expect(r.timeRange.since).toBe("2026-07-03"); // trailing settle window
    expect(r.timeRange.until).toBe("2026-07-09");
  });
});
