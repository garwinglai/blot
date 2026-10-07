import { describe, it, expect, vi, beforeEach } from "vitest";

// A plain function, not vi.fn. With a throwing vi.fn here, the refusal test failed on the thrown
// error even though subscribeAdAccount caught it and returned the right result (logged and
// confirmed). Cause not pinned down, and a plain function tests the same behavior.
let impl = async () => ({ success: true });
const calls = [];
const request = (...args) => { calls.push(args); return impl(...args); };
const reset = () => { calls.length = 0; impl = async () => ({ success: true }); };
vi.mock("@/services/integrations/meta/oauth", () => ({ createMetaClient: () => ({ request }) }));
import { connectAccountsForWebhooks, subscribeAdAccount } from "../webhookSubscription";

// Reads return the row's CURRENT metadata; updates are recorded.
function supabase(current = {}) {
  const updates = [];
  const from = () => {
    let patch = null;
    const q = {
      select: () => q,
      update: (p) => { patch = p; return q; },
      eq: async (_, id) => { if (patch) updates.push({ id, patch }); return { error: null }; },
    };
    q.eq = (col, id) => {
      if (patch) { updates.push({ id, patch }); return Promise.resolve({ error: null }); }
      return { maybeSingle: async () => ({ data: { metadata: current[id] || {} } }) };
    };
    return q;
  };
  return { client: { from }, updates };
}

describe("subscribeAdAccount", () => {
  beforeEach(reset);

  it("posts to the account's subscribed_apps with the act_ prefix", async () => {
    impl = async () => ({ success: true });
    expect(await subscribeAdAccount("t", "123")).toEqual({ ok: true });
    expect(calls[0][0]).toBe("/act_123/subscribed_apps");
    expect(calls[0][1].method).toBe("POST");
  });

  it("a refusal is reported, never thrown", async () => {
    impl = async () => { throw new Error("(#200) Permissions error"); };
    expect(await subscribeAdAccount("t", "act_1")).toEqual({ ok: false, error: "(#200) Permissions error" });
  });
});

describe("connectAccountsForWebhooks", () => {
  beforeEach(reset);

  it("records each outcome on top of the row's CURRENT metadata, not the caller's copy", async () => {
    impl = async (path) => { if (path.includes("act_2")) throw new Error("not an admin"); return { success: true }; };
    const { client, updates } = supabase({ r1: { setup_required: false, pixel_id: "p1" } });
    const res = await connectAccountsForWebhooks(client, [
      { id: "r1", ad_account_id: "act_1", access_token: "t", metadata: { stale: true } },
      { id: "r2", ad_account_id: "act_2", access_token: "t" },
      { id: "r3", ad_account_id: null, access_token: "t" },
    ], { now: new Date("2026-10-07T12:00:00Z") });
    expect(res).toEqual({ connected: ["act_1"], failed: [{ id: "act_2", error: "not an admin" }] });
    expect(updates[0]).toEqual({ id: "r1", patch: { metadata: { setup_required: false, pixel_id: "p1", webhooks_connected_at: "2026-10-07T12:00:00.000Z", webhooks_error: null } } });
    expect(updates[1].patch.metadata).toEqual({ webhooks_error: "not an admin" });
  });
});
