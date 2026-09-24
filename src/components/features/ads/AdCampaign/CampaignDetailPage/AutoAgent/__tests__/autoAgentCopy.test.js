/**
 * The footer pill's words.
 *
 * ⚠️ THE STATE IS A WORD NOW, NOT A DOT (owner call 2026-09-23). It was encoded only in the
 * colour of a 6px badge, and dogfooding walked straight into it: an agent on a campaign marked
 * "Paused on Meta" read "Monitor daily, 6:00 to 8:00 AM". The owner's question was "is there a
 * live agent? how do I know it's running or not." So `status` is one plain word and `detail` is
 * free to say what the agent does.
 *
 * The rest is what it always was: the SHORT form is what gets drawn and the sentence is the
 * accessible name, so both must say the same thing; the window, because the stored hour is a
 * deadline and the run starts two hours earlier; and the owner-paused state, which must never
 * claim to be monitoring, because go-live resumes only the agents Blot itself parked.
 */
import { describe, it, expect } from "vitest";
import { describeAutoAgent } from "../autoAgentCopy";
import { AUTO_PAUSED_REASON } from "@/lib/scheduler/agentDefaults";

const agent = (over = {}) => ({
  cadence: "daily", hour: 8, minute: 0, timezone: "America/Los_Angeles",
  is_active: false, paused_reason: AUTO_PAUSED_REASON, ...over,
});

/** Every state the pill can be in, for the rules that hold across all of them. */
const everyState = () => [
  describeAutoAgent(null, false),
  describeAutoAgent(agent(), false),
  describeAutoAgent(agent(), false, { onMeta: true }),
  describeAutoAgent(agent(), false, { onMeta: true, wentLiveAt: "2026-08-20T10:00:00Z" }),
  describeAutoAgent(agent({ paused_reason: null }), false),
  describeAutoAgent(agent({ paused_reason: "out_of_credits" }), true),
  describeAutoAgent(agent({ paused_reason: "never_launched" }), true),
  describeAutoAgent(agent({ is_active: true, paused_reason: null }), true),
  describeAutoAgent(agent({ is_active: true, paused_reason: null }), false, { isFinished: true }),
];

describe("the status word", () => {
  it("says Running only when a report is actually coming", () => {
    const live = describeAutoAgent(agent({ is_active: true, paused_reason: null }), true);
    expect(live.status).toBe("Running");
    expect(live.tone).toBe("live");
  });

  /**
   * ⚠️ WAITING AND PAUSED ARE THE LOAD-BEARING PAIR. Waiting starts on its own when the campaign
   * does; Paused needs a person. `resumeAutoPaused` restores only the agents Blot parked, so
   * calling an owner-paused agent "Waiting" promises a restart that never comes.
   */
  it("says Waiting for anything that restarts itself", () => {
    expect(describeAutoAgent(agent(), false).status).toBe("Waiting");
    expect(describeAutoAgent(agent(), false, { onMeta: true }).status).toBe("Waiting");
    expect(describeAutoAgent(agent(), false, { onMeta: true, wentLiveAt: "2026-08-20T10:00:00Z" }).status).toBe("Waiting");
  });

  it("says Paused for anything that needs a person", () => {
    expect(describeAutoAgent(agent({ paused_reason: null }), true).status).toBe("Paused");
    expect(describeAutoAgent(agent({ paused_reason: "out_of_credits" }), true).status).toBe("Paused");
    expect(describeAutoAgent(agent({ paused_reason: "meta_disconnected" }), true).status).toBe("Paused");
  });

  it("stops telling an expired agent the campaign never launched, once it has", () => {
    // Launching is exactly what the expiry notification asked for, so the past tense would be
    // the first thing they read after doing it, beside the button that finishes the job.
    const relaunched = describeAutoAgent(agent({ paused_reason: "never_launched" }), true, { onMeta: true, wentLiveAt: "2026-09-20T00:00:00Z" });
    expect(relaunched.detail).toBe("Turn it on to start watching");
    expect(relaunched.full).not.toMatch(/never went live/);
    expect(relaunched.status).toBe("Off");
  });

  it("says Off and Stopped for the two that never come back", () => {
    expect(describeAutoAgent(agent({ paused_reason: "never_launched" }), true).status).toBe("Off");
    expect(describeAutoAgent(agent(), false, { isFinished: true }).status).toBe("Stopped");
  });

  it("is one or two words everywhere, because it sits beside the name", () => {
    for (const s of everyState()) expect(s.status.split(" ").length).toBeLessThanOrEqual(3);
  });
});

describe("the sentence", () => {
  it("names the action, not the state, now that the word above it has the state", () => {
    // ⚠️ 8:00 IS THE DEADLINE. Saying "at 8:00" would promise a report at the moment the work
    // begins; the window is what the scheduler actually does, and both forms carry it.
    const live = describeAutoAgent(agent({ is_active: true, paused_reason: null }), true);
    expect(live.detail).toBe("Monitoring daily, 6:00 to 8:00 AM");
    expect(live.full).toBe("Monitors your campaign every day between 6:00 and 8:00 AM and sends you a report.");
  });

  it("points at the click that would start it, and which click depends on the campaign", () => {
    // Pushed and awaiting a first launch versus paused after a real run. Different fixes.
    expect(describeAutoAgent(agent(), false, { onMeta: true }).detail).toBe("Starts when you launch");
    expect(describeAutoAgent(agent(), false, { onMeta: true, wentLiveAt: "2026-08-20T10:00:00Z" }).detail)
      .toBe("Starts when the campaign restarts");
  });

  it("gives the reason when Blot stopped it, since each reason has a different fix", () => {
    expect(describeAutoAgent(agent({ paused_reason: "out_of_credits" }), true).detail).toBe("Out of credits");
    expect(describeAutoAgent(agent({ paused_reason: "meta_disconnected" }), true).detail).not.toBe("Out of credits");
    // Not live: the expiry is still the news. The relaunched case is covered above.
    expect(describeAutoAgent(agent({ paused_reason: "never_launched" }), false).detail).toBe("The campaign never went live");
  });

  it("falls back to the timing for an owner-paused agent, which has no reason to give", () => {
    const paused = describeAutoAgent(agent({ paused_reason: null }), false);
    expect(paused.detail).toBe("Set for daily, 6:00 to 8:00 AM");
    expect(paused.full).toBe("Paused. It was set for every day between 6:00 and 8:00 AM.");
    expect(paused.full).not.toMatch(/Monitors/);
    // Still paused, still not claimed, even once the campaign is live.
    expect(describeAutoAgent(agent({ paused_reason: null }), true).tone).toBe("paused");
  });

  it("reads the time and cadence off the row, so a retimed agent describes itself correctly", () => {
    expect(describeAutoAgent(agent({ hour: 17, minute: 30 }), false).detail)
      .toBe("Monitoring daily, 3:30 to 5:30 PM");
    expect(describeAutoAgent(agent({ cadence: "weekly", weekday: 2 }), false).detail)
      .toBe("Monitoring Tuesdays, 6:00 to 8:00 AM");
    expect(describeAutoAgent(agent({ cadence: "monthly", day_of_month: 1 }), false).detail)
      .toBe("Monitoring the 1st, 6:00 to 8:00 AM");
    // A window that crosses noon keeps both halves, where dropping one would be ambiguous.
    expect(describeAutoAgent(agent({ hour: 13 }), false).detail)
      .toBe("Monitoring daily, 11:00 AM to 1:00 PM");
  });

  it("stays short enough to sit beside the launch button", () => {
    // Not a style preference: a long line here pushes Review off a narrow panel. Wednesday is
    // the longest weekday, so it is the case that decides whether this still fits.
    const longest = [
      agent(), agent({ cadence: "weekly", weekday: 3 }), agent({ cadence: "monthly", day_of_month: 28 }),
    ];
    for (const a of longest) expect(describeAutoAgent(a, true).detail.length).toBeLessThanOrEqual(40);
    for (const s of everyState()) expect(s.detail.length).toBeLessThanOrEqual(40);
  });
});

describe("the states with nothing to draw", () => {
  it("offers to set one up when the campaign has no agent", () => {
    const none = describeAutoAgent(null, false);
    expect(none.status).toBe("Not set up");
    expect(none.full).toMatch(/No agent yet/);
  });

  /**
   * ⚠️ `findWatchableCampaign` REFUSES `completed` AND `archived`, so an offer here is a button
   * that always errors. What is worth drawing is the record of what watched it.
   */
  it("shows a finished campaign's agent as a record, never as an offer", () => {
    const done = describeAutoAgent(agent({ is_active: true, paused_reason: null }), false, { isFinished: true });
    expect(done.tone).toBe("done");
    expect(done.full).toMatch(/finished/);
    expect(done.full).not.toMatch(/Monitors/);
  });

  it("draws nothing at all when no agent ever watched a finished campaign", () => {
    expect(describeAutoAgent(null, false, { isFinished: true })).toBeNull();
  });
});

describe("house copy rules", () => {
  it("uses no em dash or semicolon, the rule for every string an owner reads", () => {
    for (const s of everyState()) {
      expect(`${s.title} ${s.status} ${s.detail} ${s.full}`).not.toMatch(/[—;]/);
    }
  });

  /**
   * ⚠️ THE 2026-09-22 CALL, UNTOUCHED. A campaign with no `meta_campaign_id` cannot be started
   * by anyone, so its agent's state is not news and the sentence keeps reading as the job.
   */
  it("leaves a plain draft saying the job", () => {
    const draft = describeAutoAgent(agent(), false, { onMeta: false });
    expect(draft.detail).toBe("Monitoring daily, 6:00 to 8:00 AM");
    expect(draft.status).toBe("Waiting");
  });
});
