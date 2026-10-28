/**
 * What this locks down is the bandwidth bill and the promise. One Graph call per OWNER (not per
 * campaign) is the difference between a sweep that scales and one that does not, and a campaign
 * that never reached Meta must cost nothing at all: there is no question to ask about it.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const refreshMetaStatuses = vi.fn();
const recordMetaDrift = vi.fn().mockResolvedValue(undefined);
const syncAgentsToCampaignStatus = vi.fn().mockResolvedValue({ paused: 0, resumed: 1 });
const pauseSchedule = vi.fn().mockResolvedValue({ paused: true });
const sendAgentExpiredEmail = vi.fn().mockResolvedValue({ success: true });
const nudgeWaitingAgent = vi.fn().mockResolvedValue(true);

vi.mock("@/services/meta/campaigns/refreshStatuses", () => ({ refreshMetaStatuses }));
vi.mock("@/services/meta/campaigns/recordMetaDrift", () => ({ recordMetaDrift }));
vi.mock("../campaignAgents", () => ({ syncAgentsToCampaignStatus }));
vi.mock("../pauseSchedule", () => ({ pauseSchedule }));
vi.mock("@/services/email/agentExpired", () => ({ sendAgentExpiredEmail }));
vi.mock("../launchNudge", () => ({ nudgeWaitingAgent }));

const { armWaitingAgents } = await import("../armWaitingAgents");
const { NEVER_LAUNCHED_REASON, MAX_WAIT_DAYS } = await import("@/lib/scheduler/agentDefaults");

// 05:50 UTC, ten minutes before a daily 8am agent's 06:00 run. Inside the check window.
const NOW = new Date("2026-09-23T05:50:00Z");
const ago = (days) => new Date(NOW.getTime() - days * 86400000).toISOString();

function agent(over = {}) {
  return {
    id: over.id || "s1",
    user_id: over.user_id || "u1",
    name: "Morning check",
    cadence: "daily", weekday: null, day_of_month: null,
    hour: 8, minute: 0, timezone: "UTC",
    notify_in_app: true, notify_email: true,
    updated_at: ago(2),
    ...over,
    campaigns: {
      id: "c1", name: "Acme", status: "paused",
      meta_campaign_id: "120000", pushed_at: ago(2),
      ...(over.campaigns || {}),
    },
  };
}

/**
 * Honours the filters, because the filters are what keep a live agent out of the schedules
 * query. The `campaigns` read is the state the arming decision is made from, so it answers
 * from the joined rows unless a test overrides it.
 */
function client(rows, campaignRows = null) {
  return {
    from: (table) => {
      if (table === "campaigns") {
        const all = campaignRows || rows.map((r) => r.campaigns);
        return {
          select: () => ({
            eq: () => ({
              in: async (_col, ids) => ({ data: all.filter((c) => ids.includes(c.id)) }),
            }),
          }),
        };
      }
      const filters = {};
      const chain = {
        select: () => chain,
        eq: (col, val) => { filters[col] = val; return chain; },
        then: (resolve) =>
          Promise.resolve({
            data: rows.filter((r) => Object.entries(filters).every(([k, v]) => r[k] === v)),
            error: null,
          }).then(resolve),
      };
      return chain;
    },
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "o@x.com" } } }) } },
  };
}

const PARKED = { is_active: false, paused_reason: "campaign_not_live" };

beforeEach(() => {
  vi.clearAllMocks();
  refreshMetaStatuses.mockResolvedValue({ updated: 0, changes: [] });
  syncAgentsToCampaignStatus.mockResolvedValue({ paused: 0, resumed: 1 });
});

describe("armWaitingAgents", () => {
  it("arms the agent when the campaign is live", async () => {
    refreshMetaStatuses.mockResolvedValue({
      changes: [{ id: "c1", metaCampaignId: "120000", name: "Acme", status: { from: "paused", to: "live" } }],
    });
    const rows = [agent(PARKED)];
    const out = await armWaitingAgents(client(rows, [{ id: "c1", name: "Acme", status: "live", meta_campaign_id: "120000" }]), { now: NOW });

    expect(syncAgentsToCampaignStatus).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: "u1", campaignEntityId: "c1", status: "live" }),
    );
    expect(out).toMatchObject({ checked: 1, armed: 1, expired: 0 });
  });

  /**
   * ⚠️ THE REGRESSION THIS MODULE WAS REWRITTEN FOR. Arming used to key off the `changes` array,
   * which holds only campaigns whose status MOVED on that read — so an agent was armed exactly
   * once, at the instant the transition was seen. Miss that instant and nothing ever tried
   * again: the status is already correct, so no later read reports a change, and
   * `resumeAutoPaused` has no other caller.
   *
   * And the instant is genuinely missable. `syncAgentsToCampaignStatus` is best-effort by
   * contract, so one swallowed error during go-live strands the agent for ever while every
   * surface says "starts when you launch" about a campaign that is running.
   */
  it("arms a STRANDED agent, whose campaign went live without anyone noticing", async () => {
    refreshMetaStatuses.mockResolvedValue({ changes: [] });
    const rows = [agent(PARKED)];
    const out = await armWaitingAgents(client(rows, [{ id: "c1", name: "Acme", status: "live", meta_campaign_id: "120000" }]), { now: NOW });

    expect(syncAgentsToCampaignStatus).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ campaignEntityId: "c1", status: "live" }),
    );
    expect(out.armed).toBe(1);
  });

  it("reminds the owner only about campaigns still not live", async () => {
    const rows = [
      agent({ ...PARKED, id: "s1", campaigns: { id: "c1", meta_campaign_id: "1", pushed_at: ago(2) } }),
      agent({ ...PARKED, id: "s2", campaigns: { id: "c2", meta_campaign_id: "2", pushed_at: ago(2) } }),
    ];
    const out = await armWaitingAgents(client(rows, [
      { id: "c1", name: "A", status: "paused", meta_campaign_id: "1" },
      { id: "c2", name: "B", status: "live", meta_campaign_id: "2" },
    ]), { now: NOW });
    expect(nudgeWaitingAgent).toHaveBeenCalledTimes(1);
    expect(nudgeWaitingAgent.mock.calls[0][1].id).toBe("s1");
    expect(out.nudged).toBe(1);
  });

  it("arms nothing while the campaign really is still paused", async () => {
    refreshMetaStatuses.mockResolvedValue({ changes: [] });
    const out = await armWaitingAgents(client([agent(PARKED)]), { now: NOW });
    expect(syncAgentsToCampaignStatus).not.toHaveBeenCalled();
    expect(out).toMatchObject({ checked: 1, armed: 0 });
  });

  it("spends ONE call on an owner with several waiting campaigns", async () => {
    const rows = [
      agent({ ...PARKED, id: "s1", campaigns: { id: "c1", meta_campaign_id: "1", pushed_at: ago(2) } }),
      agent({ ...PARKED, id: "s2", campaigns: { id: "c2", meta_campaign_id: "2", pushed_at: ago(2) } }),
      agent({ ...PARKED, id: "s3", campaigns: { id: "c3", meta_campaign_id: "3", pushed_at: ago(2) } }),
    ];
    await armWaitingAgents(client(rows), { now: NOW });
    expect(refreshMetaStatuses).toHaveBeenCalledTimes(1);
  });

  it("asks nothing about a campaign that never reached Meta", async () => {
    const row = agent({ ...PARKED, campaigns: { id: "c1", meta_campaign_id: null, pushed_at: null } });
    const out = await armWaitingAgents(client([row]), { now: NOW });
    expect(refreshMetaStatuses).not.toHaveBeenCalled();
    expect(pauseSchedule).not.toHaveBeenCalled();
    expect(out).toMatchObject({ checked: 0, armed: 0, expired: 0 });
  });

  it("leaves an agent alone until its own window is close", async () => {
    const early = new Date("2026-09-23T03:00:00Z");
    await armWaitingAgents(client([agent(PARKED)]), { now: early });
    expect(refreshMetaStatuses).not.toHaveBeenCalled();
  });

  it("stops waiting past the limit, and does not spend a call on it", async () => {
    const stale = agent({
      ...PARKED,
      updated_at: ago(MAX_WAIT_DAYS + 1),
      campaigns: { id: "c1", name: "Acme", meta_campaign_id: "120000", pushed_at: ago(MAX_WAIT_DAYS + 1) },
    });
    const out = await armWaitingAgents(client([stale]), { now: NOW });

    expect(pauseSchedule).toHaveBeenCalledWith(expect.anything(), expect.anything(), NEVER_LAUNCHED_REASON, "Acme");
    expect(refreshMetaStatuses).not.toHaveBeenCalled();
    expect(out).toMatchObject({ expired: 1, checked: 0 });
  });

  // ⚠️ The table refused `never_launched`, the row stayed waiting, and every tick re-sent it.
  it("sends no expiry email when the pause was not saved", async () => {
    pauseSchedule.mockResolvedValueOnce({ paused: false, error: "violates check constraint" });
    const stale = agent({
      ...PARKED,
      updated_at: ago(MAX_WAIT_DAYS + 1),
      campaigns: { id: "c1", name: "Acme", meta_campaign_id: "120000", pushed_at: ago(MAX_WAIT_DAYS + 1) },
    });
    const out = await armWaitingAgents(client([stale]), { now: NOW });
    expect(sendAgentExpiredEmail).not.toHaveBeenCalled();
    expect(out.expired).toBe(0);
  });

  it("emails the expiry only when the agent's email switch is on", async () => {
    const base = {
      ...PARKED,
      updated_at: ago(MAX_WAIT_DAYS + 1),
      campaigns: { id: "c1", name: "Acme", meta_campaign_id: "120000", pushed_at: ago(MAX_WAIT_DAYS + 1) },
    };
    await armWaitingAgents(client([agent({ ...base, notify_email: false })]), { now: NOW });
    expect(sendAgentExpiredEmail).not.toHaveBeenCalled();
    // The in-app word still goes out: an agent that stops silently is worse than none.
    expect(pauseSchedule).toHaveBeenCalledTimes(1);

    await armWaitingAgents(client([agent({ ...base, notify_email: true })]), { now: NOW });
    expect(sendAgentExpiredEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "o@x.com", campaignName: "Acme", days: MAX_WAIT_DAYS }),
    );
  });
});
