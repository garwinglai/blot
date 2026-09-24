/**
 * Four different facts used to arrive at the campaign footer as the single word "Paused", next
 * to a sentence implying the owner had chosen it. These lock the words apart again, and lock
 * the one distinction that decides whether "Turn on" is an honest button.
 */
import { describe, it, expect } from "vitest";
import { pausedLine, pausedShort, ownerPaused, PAUSE_REASONS } from "../pausedReason";
import { AUTO_PAUSED_REASON, MAX_WAIT_DAYS } from "../agentDefaults";

const row = (over = {}) => ({ is_active: false, paused_reason: null, last_run_at: null, ...over });

describe("pausedLine", () => {
  it("calls a never-run waiting agent what it is, not something that broke", () => {
    // The state every freshly built plan is in. "Paused: the campaign isn't live on Meta" reads
    // as a fault on a campaign nobody has launched yet.
    expect(pausedLine(row({ paused_reason: AUTO_PAUSED_REASON }))).toBe("Starts when this campaign goes live");
  });

  it("calls a campaign that RAN and stopped genuinely paused", () => {
    expect(pausedLine(row({ paused_reason: AUTO_PAUSED_REASON, last_run_at: "2026-09-01T00:00:00Z" })))
      .toBe("Paused: the campaign isn't live on Meta");
  });

  it("names each reason separately, because each has a different fix", () => {
    expect(pausedLine(row({ paused_reason: "out_of_credits" }))).toMatch(/credits/);
    expect(pausedLine(row({ paused_reason: "trial_ended" }))).toMatch(/trial/);
    expect(pausedLine(row({ paused_reason: "meta_disconnected" }))).toMatch(/Meta/);
    expect(pausedLine(row({ paused_reason: "never_launched" }))).toContain(String(MAX_WAIT_DAYS));
  });

  it("falls back to a plain word for a reason it has never heard of", () => {
    expect(pausedLine(row({ paused_reason: "something_new" }))).toBe("Paused");
  });
});

describe("pausedShort", () => {
  it("fits the footer pill, which truncates rather than wraps", () => {
    for (const key of Object.keys(PAUSE_REASONS)) {
      expect(pausedShort(row({ paused_reason: key, last_run_at: "2026-09-01T00:00:00Z" })).length)
        .toBeLessThanOrEqual(20);
    }
  });

  it("is not just the long line cut off", () => {
    expect(pausedShort(row({ paused_reason: "out_of_credits" }))).toBe("Out of credits");
  });
});

describe("ownerPaused", () => {
  it("is true only for a NULL reason, the owner's own decision", () => {
    expect(ownerPaused(row())).toBe(true);
    expect(ownerPaused(row({ paused_reason: "out_of_credits" }))).toBe(false);
    expect(ownerPaused(row({ paused_reason: AUTO_PAUSED_REASON }))).toBe(false);
    expect(ownerPaused(row({ is_active: true }))).toBe(false);
    expect(ownerPaused(null)).toBe(false);
  });
});
