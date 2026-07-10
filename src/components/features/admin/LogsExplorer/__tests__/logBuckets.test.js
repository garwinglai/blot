import { describe, it, expect } from "vitest";
import { buildDailySeries } from "../logBuckets";

const NOW = new Date("2026-07-10T12:00:00Z");

describe("buildDailySeries", () => {
  it("returns one ordered bucket per day across the window, ending today", () => {
    const s = buildDailySeries([], 7, NOW);
    expect(s).toHaveLength(7);
    expect(s[0].key).toBe("2026-07-04");
    expect(s[6].key).toBe("2026-07-10");
    expect(s[6].total).toBe(0);
  });

  it("tallies rows into the right day and level, folding unknown levels into info", () => {
    const rows = [
      { created_at: "2026-07-10T09:00:00Z", level: "error" },
      { created_at: "2026-07-10T10:00:00Z", level: "warn" },
      { created_at: "2026-07-10T11:00:00Z", level: "debug" }, // folds to info
      { created_at: "2026-07-09T08:00:00Z", level: "info" },
    ];
    const s = buildDailySeries(rows, 7, NOW);
    const today = s.find((d) => d.key === "2026-07-10");
    expect(today).toMatchObject({ error: 1, warn: 1, info: 1, total: 3 });
    expect(s.find((d) => d.key === "2026-07-09")).toMatchObject({ info: 1, total: 1 });
  });

  it("ignores rows outside the window", () => {
    const rows = [{ created_at: "2026-06-01T00:00:00Z", level: "error" }];
    const s = buildDailySeries(rows, 7, NOW);
    expect(s.reduce((n, d) => n + d.total, 0)).toBe(0);
  });
});
