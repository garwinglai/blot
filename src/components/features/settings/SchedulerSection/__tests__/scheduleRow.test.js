/**
 * The settings row's two jobs beyond listing: say where the agent stands, and offer only the
 * switch that would do something.
 *
 * ⚠️ IT DREW A PLAY BUTTON ON EVERY PAUSED AGENT, FINISHED CAMPAIGNS INCLUDED. Pressing it is
 * not harmless: a plain `is_active: true` PATCH genuinely arms the agent, so it wakes the next
 * morning, finds nothing on Meta, parks itself and sends "your agent is paused". The campaign
 * footer's chip had gated this from the start and the row had not, which is the shape of every
 * rule that gets forgotten by whichever surface ships second.
 *
 * Rendered through `react-dom/server`, the house pattern for a component test here: no jsdom.
 */
import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ScheduleRow from "../ScheduleRow";

const noop = () => {};
const row = (over = {}, campaign = {}) => ({
  id: "s1",
  name: "Morning check",
  cadence: "daily", weekday: null, day_of_month: null,
  hour: 8, minute: 0, timezone: "America/Los_Angeles",
  is_active: false, paused_reason: "campaign_not_live",
  next_run_at: null, last_run_at: null, last_run_status: null,
  ...over,
  campaigns: { id: "c1", name: "Acme", status: "paused", ...campaign },
});

const render = (schedule, onOpenCampaign = noop) =>
  renderToStaticMarkup(h(ScheduleRow, { schedule, onEdit: noop, onToggle: noop, onDelete: noop, onOpenCampaign }));

describe("the switch", () => {
  it("is not offered while the campaign is not live", () => {
    const html = render(row());
    expect(html).not.toMatch(/Turn on Morning check/);
    // Edit and Delete stay: neither is a footgun.
    expect(html).toMatch(/Edit Morning check/);
    expect(html).toMatch(/Delete Morning check/);
  });

  it("is not offered on a finished campaign, which can never be watched again", () => {
    for (const status of ["completed", "archived"]) {
      const html = render(row({}, { status }));
      expect(html).not.toMatch(/Turn on Morning check/);
      expect(html).not.toMatch(/Pause Morning check/);
    }
  });

  it("is offered in the right direction once the campaign is live", () => {
    expect(render(row({}, { status: "live" }))).toMatch(/Turn on Morning check/);
    expect(render(row({ is_active: true, paused_reason: null }, { status: "live" })))
      .toMatch(/Pause Morning check/);
  });
});

describe("the state line", () => {
  it("says a finished campaign finished, not that the agent starts at go-live", () => {
    const html = render(row({}, { status: "completed" }));
    expect(html).toMatch(/The campaign finished/);
    expect(html).not.toMatch(/Starts when/);
  });

  /**
   * ⚠️ THE ROW USED TO SAY NOTHING HERE AND PROMISE A NEXT RUN. An agent can be on while its
   * campaign is not — paused in Ads Manager, before the next read notices — and a blank line
   * beside "Next one starts Mon, Sep 22" reads as healthy when the next run will stop it.
   */
  it("does not promise a next run on an agent whose campaign has stopped", () => {
    const html = render(row({ is_active: true, paused_reason: null, next_run_at: "2099-01-01T14:00:00Z" }));
    expect(html).not.toMatch(/Next one starts/);
    expect(html).toMatch(/Waiting for this campaign to run again/);
  });

  it("still promises one when the campaign really is live", () => {
    const html = render(row(
      { is_active: true, paused_reason: null, next_run_at: "2099-01-01T14:00:00Z" },
      { status: "live" },
    ));
    expect(html).toMatch(/Next one starts/);
  });

  it("names the reason Blot stopped it, since each has a different fix", () => {
    expect(render(row({ paused_reason: "out_of_credits" }))).toMatch(/ran out of credits/);
    expect(render(row({ paused_reason: "never_launched" }))).toMatch(/go live/);
  });
});

describe("the status word", () => {
  /**
   * ⚠️ THE SAME VOCABULARY AS THE CAMPAIGN FOOTER'S PILL, from the same function. An owner
   * scanning five agents reads the top line of each and nothing else, and "is this one running"
   * was the question that line could not answer.
   */
  it("says where each agent stands on the line the eye lands on", () => {
    expect(render(row())).toMatch(/Waiting/);
    expect(render(row({ is_active: true, paused_reason: null }, { status: "live" }))).toMatch(/Running/);
    expect(render(row({ paused_reason: null }))).toMatch(/Paused/);
    expect(render(row({ paused_reason: "never_launched" }))).toMatch(/Off/);
    expect(render(row({}, { status: "completed" }))).toMatch(/Stopped/);
  });

  it("never calls a parked agent Paused, which would send someone hunting for a button", () => {
    // Waiting restarts itself at go-live; Paused needs a person. resumeAutoPaused restores only
    // the first, so the two words cannot be swapped.
    const html = render(row());
    expect(html).toMatch(/Waiting/);
    expect(html).not.toMatch(/·\s*<\/span><span[^>]*>Paused/);
  });
});

describe("the campaign name", () => {
  it("is a button, and says so without waiting for a hover", () => {
    const html = render(row());
    expect(html).toMatch(/<button[^>]*>Acme<\/button>/);
    // A permanent underline: the only route from an agent to its campaign should not hide.
    expect(html).toMatch(/underline decoration-slate\/30/);
  });

  it("is plain text when there is nowhere to go", () => {
    const orphan = { ...row(), campaigns: null };
    const html = renderToStaticMarkup(h(ScheduleRow, { schedule: orphan, onEdit: noop, onToggle: noop, onDelete: noop, onOpenCampaign: noop }));
    expect(html).toMatch(/Campaign removed/);
    expect(html).not.toMatch(/<button[^>]*>Campaign removed/);
  });
});
