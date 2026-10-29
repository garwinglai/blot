import { describe, it, expect } from "vitest";
import { pageReadToConfirm } from "../pageReadToConfirm";

const NOW = Date.parse("2026-10-28T12:00:00Z");
const DAY = 86400000;
const at = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString();

describe("pageReadToConfirm", () => {
  it("asks when a page read from this week would be reused, dated by the oldest one", () => {
    expect(pageReadToConfirm([{ analyzed_at: at(2) }, { analyzed_at: at(5) }], NOW)).toEqual({ since: at(5) });
  });

  it("does not ask when every read is old enough to be read again anyway", () => {
    expect(pageReadToConfirm([{ analyzed_at: at(8) }], NOW)).toBeNull();
  });

  it("does not ask when the last report read no page", () => {
    expect(pageReadToConfirm([], NOW)).toBeNull();
    expect(pageReadToConfirm(undefined, NOW)).toBeNull();
  });
});
