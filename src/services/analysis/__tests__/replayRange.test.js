import { describe, it, expect } from "vitest";
import { replayRange } from "../fetchFreshData";

// The agent eval reads a campaign as it stood on a past MORNING. Every window has to end
// the day before, because at a morning read the day itself has no data yet.
describe("replayRange", () => {
  it("ends every window on the day before the morning being replayed", () => {
    expect(replayRange("last_7d", "2026-08-10")).toEqual({ since: "2026-08-03", until: "2026-08-09" });
    expect(replayRange("last_14d", "2026-08-10")).toEqual({ since: "2026-07-27", until: "2026-08-09" });
    expect(replayRange("yesterday", "2026-08-10")).toEqual({ since: "2026-08-09", until: "2026-08-09" });
  });

  it("reaches far back for lifetime, inside Meta's 37-month limit", () => {
    const { since, until } = replayRange("maximum", "2026-08-10");
    expect(until).toBe("2026-08-09");
    expect(since < "2024-01-01").toBe(true);
  });

  it("crosses month and year boundaries", () => {
    expect(replayRange("last_7d", "2026-01-03")).toEqual({ since: "2025-12-27", until: "2026-01-02" });
  });

  // "today" has no fixed range on a morning replay: the caller skips it instead.
  it("refuses a preset it cannot fix", () => {
    expect(() => replayRange("today", "2026-08-10")).toThrow();
  });
});
