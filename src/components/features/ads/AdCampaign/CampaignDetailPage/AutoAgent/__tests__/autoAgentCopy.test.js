/**
 * The footer pill's words.
 *
 * Three things it must get right. The SHORT form is what gets drawn and the sentence is the
 * accessible name, so both have to say the same thing. The window, because the stored hour is a
 * deadline and the run starts two hours earlier, so a single time is wrong at one end. And the
 * owner-paused state, which must never claim to be monitoring: go-live resumes only the agents
 * Blot itself parked, so telling a hand-paused one it watches anything is untrue.
 */
import { describe, it, expect } from "vitest";
import { describeAutoAgent } from "../autoAgentCopy";
import { AUTO_PAUSED_REASON } from "@/lib/scheduler/agentDefaults";

const agent = (over = {}) => ({
  cadence: "daily", hour: 8, minute: 0, timezone: "America/Los_Angeles",
  is_active: false, paused_reason: AUTO_PAUSED_REASON, ...over,
});

describe("describeAutoAgent", () => {
  it("draws the short form and keeps the sentence for the accessible name", () => {
    // ⚠️ 8:00 IS THE DEADLINE. Saying "at 8:00" would promise a report at the moment the work
    // begins; the window is what the scheduler actually does, and both forms carry it.
    const live = describeAutoAgent(agent({ is_active: true, paused_reason: null }), true);
    expect(live.tone).toBe("live");
    expect(live.detail).toBe("Monitor daily, 6:00 to 8:00 AM");
    expect(live.full).toBe("Monitors your campaign every day between 6:00 and 8:00 AM and sends you a report.");
  });

  it("keeps the drawn line short enough to sit beside the launch button", () => {
    // Not a style preference: a long line here pushes Review off a narrow panel. The sentence
    // is allowed to be long because nothing lays out around it.
    // Wednesday is the longest weekday, so it is the case that decides whether this still fits.
    for (const a of [agent(), agent({ cadence: "weekly", weekday: 3 }), agent({ cadence: "monthly", day_of_month: 28 })]) {
      expect(describeAutoAgent(a, true).detail.length).toBeLessThanOrEqual(36);
    }
  });

  it("says the same job before launch, and marks it waiting rather than live", () => {
    // The state every freshly built plan is in. The words are the agent's standing job; the dot
    // is what separates waiting from running.
    for (const a of [agent(), agent({ is_active: true, paused_reason: null })]) {
      const waiting = describeAutoAgent(a, false);
      expect(waiting.tone).toBe("waiting");
      expect(waiting.detail).toBe("Monitor daily, 6:00 to 8:00 AM");
    }
  });

  it("never tells an owner-paused agent it is monitoring anything", () => {
    // ⚠️ THE DISTINCTION `paused_reason` EXISTS FOR. A null reason is the owner's own decision,
    // which go-live does not undo.
    const paused = describeAutoAgent(agent({ paused_reason: null }), false);
    expect(paused.tone).toBe("paused");
    expect(paused.detail).toBe("Paused");
    expect(paused.full).toBe("Paused. It was set for every day between 6:00 and 8:00 AM.");
    expect(paused.full).not.toMatch(/Monitors/);
    // Still paused, still not claimed, even once the campaign is live.
    expect(describeAutoAgent(agent({ paused_reason: null }), true).tone).toBe("paused");
  });

  it("offers to set one up when the plan has no agent", () => {
    const none = describeAutoAgent(null, false);
    expect(none.tone).toBe("none");
    expect(none.detail).toBe("Not set up");
    expect(none.full).toMatch(/No agent yet/);
  });

  it("reads the time and cadence off the row, so a retimed agent describes itself correctly", () => {
    expect(describeAutoAgent(agent({ hour: 17, minute: 30 }), false).detail)
      .toBe("Monitor daily, 3:30 to 5:30 PM");
    expect(describeAutoAgent(agent({ cadence: "weekly", weekday: 2 }), false).detail)
      .toBe("Monitor Tuesdays, 6:00 to 8:00 AM");
    expect(describeAutoAgent(agent({ cadence: "monthly", day_of_month: 1 }), false).detail)
      .toBe("Monitor the 1st, 6:00 to 8:00 AM");
    // A window that crosses noon keeps both halves, where dropping one would be ambiguous.
    expect(describeAutoAgent(agent({ hour: 13 }), false).detail)
      .toBe("Monitor daily, 11:00 AM to 1:00 PM");
  });

  it("uses no em dash or semicolon, the house rule for every string an owner reads", () => {
    const states = [
      describeAutoAgent(null, false),
      describeAutoAgent(agent(), false),
      describeAutoAgent(agent({ paused_reason: null }), false),
      describeAutoAgent(agent({ is_active: true, paused_reason: null }), true),
    ];
    for (const s of states) {
      expect(`${s.title} ${s.detail} ${s.full}`).not.toMatch(/[—;]/);
    }
  });
});
