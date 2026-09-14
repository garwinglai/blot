import { describe, it, expect } from "vitest";
import { statusKey } from "../deliveryStatus";

const NOW = Date.parse("2026-08-20T12:00:00Z");
const ago = (ms) => new Date(NOW - ms).toISOString();
const HOUR = 3600_000;
const DAY = 24 * HOUR;

describe("statusKey", () => {
  // An ACTIVE campaign with isSpending reads "live".
  it("calls a spending campaign live", () => {
    const c = { status: "Active", isSpending: true, createdTime: ago(30 * DAY) };
    expect(statusKey(c, ago(30 * DAY), NOW)).toBe("live");
  });

  // "Idle" implies a broken campaign. Inside the first 24 hours no spend is normal.
  it("does not call a just-launched campaign idle", () => {
    const c = { status: "Active", isSpending: false, createdTime: ago(13 * 60_000) };
    expect(statusKey(c, ago(13 * 60_000), NOW)).toBe("live");
    expect(statusKey(c, ago(23 * HOUR), NOW)).toBe("live");
  });

  it("does call an established campaign that really is not spending idle", () => {
    const c = { status: "Active", isSpending: false, createdTime: ago(30 * DAY) };
    expect(statusKey(c, ago(30 * DAY), NOW)).toBe("idle");
  });

  // A failed spend lookup must not read as "idle".
  it("does not accuse a campaign when the spend check failed", () => {
    const c = {
      status: "Active",
      isSpending: false,
      spendStatusUnknown: true,
      createdTime: ago(30 * DAY),
    };
    expect(statusKey(c, ago(30 * DAY), NOW)).toBe("live");
  });

  // The grace runs from when the owner switched it on, not from Meta's creation time.
  it("measures the grace from go-live, not from creation", () => {
    const c = { status: "Active", isSpending: false, createdTime: ago(30 * DAY) };
    expect(statusKey(c, ago(5 * 60_000), NOW)).toBe("live");
  });

  // Pushed-but-never-run and ran-then-stopped are both switched off, and they
  // are not the same sentence.
  it("tells never-started apart from ran-and-stopped", () => {
    const c = { status: "Paused" };
    expect(statusKey(c, null, NOW)).toBe("in_meta_drafts");
    expect(statusKey(c, ago(2 * DAY), NOW)).toBe("paused");
  });

  // The Plan-panel brief passes the DB row, whose status is lowercase.
  it("reads the DB row's casing too", () => {
    expect(statusKey({ status: "paused" }, ago(DAY), NOW)).toBe("paused");
    expect(statusKey({ status: "paused" }, null, NOW)).toBe("in_meta_drafts");
    expect(statusKey({ status: "planning" }, null, NOW)).toBe("planning");
    expect(statusKey({}, null, NOW)).toBe("draft");
    expect(statusKey(null, null, NOW)).toBe("draft");
  });

  // A malformed timestamp must not read as "launched just now" forever.
  it("falls back to creation age when go-live is unparseable", () => {
    const c = { status: "Active", isSpending: false, createdTime: ago(30 * DAY) };
    expect(statusKey(c, "not-a-date", NOW)).toBe("idle");
  });
});
