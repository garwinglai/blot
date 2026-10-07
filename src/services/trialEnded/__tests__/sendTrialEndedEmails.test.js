import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/email/campaignAlerts", () => ({ sendCriticalAlert: vi.fn(async () => ({ success: true })) }));
import { sendCriticalAlert } from "@/services/email/campaignAlerts";
import { sendTrialEndedEmails, trialEndedCopy } from "../sendTrialEndedEmails";

const NOW = Date.parse("2026-10-07T12:00:00Z");
const DAY = 86400000;
const started = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString();

// Tables answer with fixed rows; notifications inserts are recorded.
function admin({ grants = [], credits = {}, told = [], live = 0 } = {}) {
  const inserts = [];
  const from = (table) => {
    let userId = null;
    const q = {
      select: () => q, gte: () => q, not: () => q,
      eq: (col, val) => { if (col === "user_id") userId = val; return q; },
      limit: async () => ({ data: told }),
      maybeSingle: async () => ({ data: credits[userId] || { plan: "free", subscription_status: "inactive" } }),
      insert: async (row) => { inserts.push(row); return { error: null }; },
      then: (res) => res(table === "trial_grants" ? { data: grants } : { count: live }),
    };
    return q;
  };
  return { client: { from }, inserts };
}

describe("sendTrialEndedEmails", () => {
  beforeEach(() => sendCriticalAlert.mockClear());

  it("emails a trial that ended today, once, with the billing link", async () => {
    const { client, inserts } = admin({ grants: [{ first_user_id: "u1", trial_started_at: started(7.2), trial_extra_days: 0 }], live: 2 });
    const res = await sendTrialEndedEmails(client, { now: NOW });
    expect(res.sent).toEqual(["u1"]);
    expect(inserts[0]).toMatchObject({ user_id: "u1", type: "trial_ended" });
    const payload = sendCriticalAlert.mock.calls[0][2];
    expect(payload.ctaPath).toBe("/home?panel=settings&tab=billing");
    expect(payload.body).toContain("Your live campaigns keep running");
  });

  it("skips trials still running, ended long ago, or comped past today", async () => {
    const { client } = admin({ grants: [
      { first_user_id: "a", trial_started_at: started(5), trial_extra_days: 0 },
      { first_user_id: "b", trial_started_at: started(20), trial_extra_days: 0 },
      { first_user_id: "c", trial_started_at: started(7.2), trial_extra_days: 3 },
    ] });
    expect((await sendTrialEndedEmails(client, { now: NOW })).sent).toEqual([]);
  });

  it("skips someone who subscribed, and someone already told", async () => {
    const grants = [{ first_user_id: "u1", trial_started_at: started(7.2) }];
    expect((await sendTrialEndedEmails(admin({ grants, credits: { u1: { plan: "light", subscription_status: "active" } } }).client, { now: NOW })).sent).toEqual([]);
    expect((await sendTrialEndedEmails(admin({ grants, told: [{ id: "n" }] }).client, { now: NOW })).sent).toEqual([]);
  });

  it("a dry run lists who would get it and sends nothing", async () => {
    const { client, inserts } = admin({ grants: [{ first_user_id: "u1", trial_started_at: started(7.2) }] });
    expect(await sendTrialEndedEmails(client, { now: NOW, dryRun: true })).toEqual({ sent: [], wouldSend: ["u1"] });
    expect(inserts).toHaveLength(0);
    expect(sendCriticalAlert).not.toHaveBeenCalled();
  });

  it("copy has no em dashes or semicolons, and drops the campaign line with none live", () => {
    for (const n of [0, 1, 3]) {
      const c = trialEndedCopy(n);
      expect(c.title + c.body + c.note).not.toMatch(/[—;]/);
    }
    expect(trialEndedCopy(0).body).not.toContain("live campaign");
    expect(trialEndedCopy(1).body).toContain("Your live campaigns keep running");
  });
});
