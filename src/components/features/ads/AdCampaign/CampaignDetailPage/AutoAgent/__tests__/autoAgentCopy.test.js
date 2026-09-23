/**
 * The footer sentence. What matters is that it never claims a report is coming when none is.
 *
 * The plan page already shipped one promise nothing performed ("Checked every morning once
 * live", on 43 plans with zero schedules). These pin the three states apart so that mistake
 * cannot be made again in a louder place.
 */
import { describe, it, expect } from "vitest";
import { describeAutoAgent } from "../autoAgentCopy";
import { AUTO_PAUSED_REASON } from "@/lib/scheduler/agentDefaults";

const agent = (over = {}) => ({
  cadence: "daily", hour: 8, minute: 0, timezone: "America/Los_Angeles",
  is_active: false, paused_reason: AUTO_PAUSED_REASON, ...over,
});

describe("describeAutoAgent", () => {
  it("only says it is checking the campaign when the campaign is actually live", () => {
    const live = describeAutoAgent(agent({ is_active: true, paused_reason: null }), true);
    expect(live.tone).toBe("live");
    expect(live.detail).toBe("Checking this campaign every day at 8:00 AM and sending you a report.");
  });

  it("says a pre-launch agent STARTS at launch instead of claiming it is watching", () => {
    // The state every freshly built plan is in, and the one most likely to be described wrongly.
    const waiting = describeAutoAgent(agent(), false);
    expect(waiting.tone).toBe("waiting");
    expect(waiting.detail).toBe("Ready for every day at 8:00 AM. Starts once this campaign is live.");
    expect(waiting.detail).not.toMatch(/checking|sending/i);

    // Switched on but the campaign still isn't running: same truth, not the live sentence.
    const onButNotLive = describeAutoAgent(agent({ is_active: true, paused_reason: null }), false);
    expect(onButNotLive.tone).toBe("waiting");
    expect(onButNotLive.detail).toMatch(/Starts once this campaign is live/);
  });

  it("never tells an owner-paused agent it will start at launch", () => {
    // ⚠️ THE DISTINCTION `paused_reason` EXISTS FOR. Going live resumes only what Blot paused,
    // so promising a hand-paused agent will start is a promise nothing keeps.
    const paused = describeAutoAgent(agent({ paused_reason: null }), false);
    expect(paused.tone).toBe("paused");
    expect(paused.detail).toBe("Paused. It was set for every day at 8:00 AM.");
    expect(paused.detail).not.toMatch(/starts once/i);

    // Still paused, still not promised, even once the campaign is live.
    expect(describeAutoAgent(agent({ paused_reason: null }), true).tone).toBe("paused");
  });

  it("offers to set one up when the plan has no agent", () => {
    const none = describeAutoAgent(null, false);
    expect(none.tone).toBe("none");
    expect(none.detail).toMatch(/Not set up/);
  });

  it("reads the time off the row, so a retimed agent describes itself correctly", () => {
    expect(describeAutoAgent(agent({ hour: 17, minute: 30 }), false).detail)
      .toMatch(/every day at 5:30 PM/);
    expect(describeAutoAgent(agent({ cadence: "weekly", weekday: 2 }), false).detail)
      .toMatch(/every Tuesday at 8:00 AM/);
  });

  it("uses no em dash or semicolon, the house rule for every string an owner reads", () => {
    const states = [
      describeAutoAgent(null, false),
      describeAutoAgent(agent(), false),
      describeAutoAgent(agent({ paused_reason: null }), false),
      describeAutoAgent(agent({ is_active: true, paused_reason: null }), true),
    ];
    for (const s of states) {
      expect(`${s.title} ${s.detail}`).not.toMatch(/[—;]/);
    }
  });
});
