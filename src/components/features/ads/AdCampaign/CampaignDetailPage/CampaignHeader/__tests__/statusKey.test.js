import { describe, it, expect } from "vitest";
import { statusKey } from "../deliveryStatus";

const NOW = Date.parse("2026-08-20T12:00:00Z");
const ago = (ms) => new Date(NOW - ms).toISOString();
const HOUR = 3600_000;
const DAY = 24 * HOUR;

describe("statusKey", () => {
  /**
   * ⚠️ THE BUG THIS EXISTS FOR. getCampaign called transformCampaign without its
   * extras, so `isSpending` fell to its `|| false` default on every
   * single-campaign read — and this function turned that into "idle". The
   * campaign page could not display "Live on Meta" at all: every ACTIVE
   * campaign, spending or not, read "Idle on Meta", while the list view (which
   * passed the extras) said "Live" about the same campaign.
   */
  it("calls a spending campaign live", () => {
    const c = { status: "Active", isSpending: true, createdTime: ago(30 * DAY) };
    expect(statusKey(c, ago(30 * DAY), NOW)).toBe("live");
  });

  /**
   * ⚠️ "IDLE" IS AN ACCUSATION. It means Meta is running this and charging you
   * nothing, which points at a broken campaign. A campaign switched on ten
   * minutes ago has spent nothing because delivery has not started, which is how
   * every campaign begins.
   */
  it("does not call a just-launched campaign idle", () => {
    const c = { status: "Active", isSpending: false, createdTime: ago(13 * 60_000) };
    expect(statusKey(c, ago(13 * 60_000), NOW)).toBe("live");
    expect(statusKey(c, ago(23 * HOUR), NOW)).toBe("live");
  });

  it("does call an established campaign that really is not spending idle", () => {
    const c = { status: "Active", isSpending: false, createdTime: ago(30 * DAY) };
    expect(statusKey(c, ago(30 * DAY), NOW)).toBe("idle");
  });

  /**
   * ⚠️ NOT KNOWING IS NOT THE SAME AS KNOWING IT ISN'T, and only one of the two
   * is worth alarming someone about. A failed spend lookup must not manufacture
   * a problem the campaign may not have.
   */
  it("does not accuse a campaign when the spend check failed", () => {
    const c = {
      status: "Active",
      isSpending: false,
      spendStatusUnknown: true,
      createdTime: ago(30 * DAY),
    };
    expect(statusKey(c, ago(30 * DAY), NOW)).toBe("live");
  });

  /**
   * The grace runs from when the owner switched it ON, not from when Meta
   * created the object: a campaign built last week and switched on a minute ago
   * has had a minute.
   */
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
