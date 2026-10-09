import { describe, it, expect } from "vitest";
import { dailyFromBuckets } from "../pixelDaily";

const bucket = (start_time, data) => ({ start_time, aggregation: "event", data });

describe("dailyFromBuckets", () => {
  it("groups hourly buckets by the account's local day and keeps every day, empty ones too", () => {
    const rows = [
      bucket("2026-10-02T18:00:00+0000", [{ value: "Purchase", count: "2" }, { value: "PageView", count: "40" }]),
      // 03:00 UTC on the 3rd is still the 2nd in Los Angeles
      bucket("2026-10-03T03:00:00+0000", [{ value: "Purchase", count: "1" }]),
      bucket("2026-10-04T20:00:00+0000", [{ value: "PageView", count: "35" }]),
    ];
    const out = dailyFromBuckets(rows, { timeZone: "America/Los_Angeles", from: "2026-10-02", to: "2026-10-04" });
    expect(out).toEqual([
      { date: "2026-10-02", counts: { PURCHASE: 3, PAGEVIEW: 40 } },
      { date: "2026-10-03", counts: {} },
      { date: "2026-10-04", counts: { PAGEVIEW: 35 } },
    ]);
  });
  it("ignores buckets outside the range", () => {
    expect(dailyFromBuckets([bucket("2026-09-01T12:00:00+0000", [{ value: "Purchase", count: "9" }])], { from: "2026-10-01", to: "2026-10-01" }))
      .toEqual([{ date: "2026-10-01", counts: {} }]);
  });
});
