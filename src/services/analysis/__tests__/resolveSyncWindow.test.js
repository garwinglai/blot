import { describe, it, expect } from "vitest";
import { resolveSyncWindow } from "../syncMetrics";

const NOW = new Date("2026-07-10T06:00:00Z"); // yesterday = 2026-07-09

describe("resolveSyncWindow", () => {
  it("first run (no prior data) backfills the last 30 days", () => {
    expect(resolveSyncWindow(null, NOW)).toEqual({ datePreset: "last_30d", firstRun: true });
  });

  it("caught-up account pulls just yesterday (re-pull the last day)", () => {
    // last synced = yesterday → since == until == yesterday
    expect(resolveSyncWindow("2026-07-09", NOW)).toEqual({
      timeRange: { since: "2026-07-09", until: "2026-07-09" }, firstRun: false,
    });
  });

  it("a missed run backfills the gap from the last synced day through yesterday", () => {
    // last synced 3 days before yesterday → fills 07-06..07-09
    expect(resolveSyncWindow("2026-07-06", NOW)).toEqual({
      timeRange: { since: "2026-07-06", until: "2026-07-09" }, firstRun: false,
    });
  });

  it("caps a long outage at 30 days so it can't pull years of history", () => {
    const r = resolveSyncWindow("2025-01-01", NOW);
    expect(r.timeRange.until).toBe("2026-07-09");
    expect(r.timeRange.since).toBe("2026-06-10"); // 30 days before 2026-07-10
  });

  it("never returns since after until when the last synced date is already current", () => {
    const r = resolveSyncWindow("2026-07-15", NOW); // ahead of yesterday somehow
    expect(r.timeRange.since).toBe("2026-07-09");
    expect(r.timeRange.until).toBe("2026-07-09");
  });
});
