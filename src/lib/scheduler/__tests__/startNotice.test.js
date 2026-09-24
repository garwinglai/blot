/**
 * The promise this modal makes about when a report arrives. Getting it wrong is not a cosmetic
 * miss: an owner sets up a morning report, nothing comes, and the feature reads as broken.
 *
 * The case that made this file necessary is the SILENT one. Creating an agent on a campaign
 * that is not live is correct and is the product's main flow, but the modal said nothing about
 * it, so the owner had no way to know it would not run tomorrow.
 */
import { describe, it, expect } from "vitest";
import { agentStartNotice } from "../startNotice";

const DAILY = { cadence: "daily", weekday: null, day_of_month: null, hour: 8, minute: 0, timezone: "America/Los_Angeles" };

describe("agentStartNotice, campaign not live", () => {
  it("tells a never-launched campaign to launch", () => {
    const line = agentStartNotice(DAILY, { isLive: false, wentLiveAt: null });
    expect(line).toMatch(/isn't live on Meta yet/);
    expect(line).toMatch(/launch it/);
    expect(line).not.toMatch(/paused/);
  });

  it("tells a paused campaign to turn it back on, which is a different fix", () => {
    const line = agentStartNotice(DAILY, { isLive: false, wentLiveAt: "2026-09-01T00:00:00Z" });
    expect(line).toMatch(/paused on Meta/);
    expect(line).toMatch(/turn it back on/);
    expect(line).not.toMatch(/launch it/);
  });

  it("still says it when EDITING, because that is the 'why isn't this running' answer", () => {
    expect(agentStartNotice(DAILY, { isLive: false, wentLiveAt: null, editing: true })).toBeTruthy();
  });
});

describe("agentStartNotice, campaign live", () => {
  it("names the day and the window for a new agent", () => {
    // ⚠️ NOT THE WORD "TOMORROW". nextRunAt applies the lead and refuses an instant already
    // gone, so the day depends on the hour it is set up at.
    const line = agentStartNotice(DAILY, { isLive: true, wentLiveAt: "2026-09-01T00:00:00Z" });
    expect(line).toMatch(/^Your first report arrives \w+, \w+ \d+, between .+\.$/);
    expect(line).toMatch(/6:00 and 8:00 AM/);
  });

  it("says nothing when editing one that is already running", () => {
    // The next run is on the footer pill and the settings row; a third copy is a third thing
    // to keep in step.
    expect(agentStartNotice(DAILY, { isLive: true, editing: true })).toBeNull();
  });

  it("says nothing rather than guessing when the cadence cannot be resolved", () => {
    expect(agentStartNotice({ ...DAILY, timezone: "Mars/Olympus" }, { isLive: true })).toBeNull();
  });
});

describe("agentStartNotice copy", () => {
  it("uses no em dash or semicolon, the house rule for every string an owner reads", () => {
    const lines = [
      agentStartNotice(DAILY, { isLive: false, wentLiveAt: null }),
      agentStartNotice(DAILY, { isLive: false, wentLiveAt: "2026-09-01T00:00:00Z" }),
      agentStartNotice(DAILY, { isLive: true }),
    ];
    for (const line of lines) expect(line).not.toMatch(/[—;]/);
  });

  it("names the thing that would start it, never just that it will not run", () => {
    for (const wentLiveAt of [null, "2026-09-01T00:00:00Z"]) {
      expect(agentStartNotice(DAILY, { isLive: false, wentLiveAt })).toMatch(/Blot starts watching/);
    }
  });
});
