/**
 * The sweep sees a waiting agent three ticks a morning, every morning. Each reminder must go
 * out once, and never without the note that records it.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const sendLaunchNudgeEmail = vi.fn().mockResolvedValue({ success: true });
vi.mock("@/services/email/launchNudge", async (orig) => ({
  ...(await orig()),
  sendLaunchNudgeEmail,
}));

const { nudgeWaitingAgent } = await import("../launchNudge");

const NOW = new Date("2026-10-28T12:50:00Z");
const ago = (days) => new Date(NOW.getTime() - days * 86400000).toISOString();

function row(days, over = {}) {
  return {
    id: "s1", user_id: "u1", name: "Morning check", notify_email: true, updated_at: ago(days),
    campaigns: { id: "c1", name: "Acme", meta_campaign_id: "120", pushed_at: ago(days) },
    ...over,
  };
}

/** `sent` holds the stages already recorded, as the notifications table would. */
function client({ sent = [], insertError = null } = {}) {
  const inserted = [];
  return {
    inserted,
    from: () => {
      const f = {};
      const chain = {
        select: () => chain,
        eq: (col, val) => { f[col] = val; return chain; },
        gte: () => chain,
        limit: async () => ({ data: sent.includes(f["metadata->>launch_nudge"]) ? [{ id: "n" }] : [] }),
        insert: async (r) => { inserted.push(r); return { error: insertError }; },
      };
      return chain;
    },
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "o@x.com" } } }) } },
  };
}

beforeEach(() => vi.clearAllMocks());

describe("nudgeWaitingAgent", () => {
  it("sends the day-1 reminder once the push is a day old", async () => {
    const admin = client();
    expect(await nudgeWaitingAgent(admin, row(1.2), NOW)).toBe(true);
    expect(admin.inserted[0].metadata.launch_nudge).toBe(1);
    expect(sendLaunchNudgeEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "o@x.com", stage: 1 }));
  });

  it("does not repeat a stage already sent", async () => {
    const admin = client({ sent: ["1"] });
    expect(await nudgeWaitingAgent(admin, row(3), NOW)).toBe(false);
    expect(sendLaunchNudgeEmail).not.toHaveBeenCalled();
  });

  it("sends day 7 even after day 1 went out", async () => {
    const admin = client({ sent: ["1"] });
    expect(await nudgeWaitingAgent(admin, row(7.5), NOW)).toBe(true);
    expect(sendLaunchNudgeEmail).toHaveBeenCalledWith(expect.objectContaining({ stage: 7 }));
  });

  it("sends nothing on push day", async () => {
    expect(await nudgeWaitingAgent(client(), row(0.3), NOW)).toBe(false);
  });

  it("sends no email when the note was not saved", async () => {
    const admin = client({ insertError: { message: "boom" } });
    expect(await nudgeWaitingAgent(admin, row(2), NOW)).toBe(false);
    expect(sendLaunchNudgeEmail).not.toHaveBeenCalled();
  });

  it("keeps to the bell when the agent's email switch is off", async () => {
    const admin = client();
    expect(await nudgeWaitingAgent(admin, row(2, { notify_email: false }), NOW)).toBe(true);
    expect(sendLaunchNudgeEmail).not.toHaveBeenCalled();
  });
});
