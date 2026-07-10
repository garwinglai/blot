import { describe, it, expect } from "vitest";
import { maybeNudgeActivation } from "../notifyActivation";

// Stub client routed by table. Each select chain resolves at .limit(); insert captures.
//   campaign_plans → { data: plans }   (engagement check)
//   notifications  → { data: prior }   (fire-once check) / insert captures the row
//   campaigns      → { data: live, count } (live imported campaigns)
function makeClient({ plans = [], prior = [], live = [], count = 0 } = {}) {
  const calls = { inserted: null };
  function chainFor(table) {
    const chain = {
      select: () => chain,
      eq: () => chain,
      limit: () => {
        if (table === "campaign_plans") return Promise.resolve({ data: plans, error: null });
        if (table === "notifications") return Promise.resolve({ data: prior, error: null });
        if (table === "campaigns") return Promise.resolve({ data: live, count, error: null });
        return Promise.resolve({ data: [], error: null });
      },
      insert: (row) => { calls.inserted = row; return Promise.resolve({ error: null }); },
    };
    return chain;
  }
  return { client: { from: (t) => chainFor(t) }, calls };
}

const ELIGIBLE = { plans: [], prior: [], live: [{ meta_campaign_id: "m1", name: "Ellie Pad" }], count: 2 };

describe("maybeNudgeActivation", () => {
  it("skips a user who already engaged (has a plan row)", async () => {
    const { client, calls } = makeClient({ ...ELIGIBLE, plans: [{ id: "p1" }] });
    expect(await maybeNudgeActivation(client, "u")).toEqual({ created: 0 });
    expect(calls.inserted).toBeNull();
  });

  it("fires once — skips if a prior activation nudge exists", async () => {
    const { client, calls } = makeClient({ ...ELIGIBLE, prior: [{ id: "n1" }] });
    expect(await maybeNudgeActivation(client, "u")).toEqual({ created: 0 });
    expect(calls.inserted).toBeNull();
  });

  it("skips when there are no live imported campaigns", async () => {
    const { client, calls } = makeClient({ plans: [], prior: [], live: [], count: 0 });
    expect(await maybeNudgeActivation(client, "u")).toEqual({ created: 0 });
    expect(calls.inserted).toBeNull();
  });

  it("nudges an eligible user, pointing at their first campaign", async () => {
    const { client, calls } = makeClient(ELIGIBLE);
    expect(await maybeNudgeActivation(client, "u")).toEqual({ created: 1 });
    expect(calls.inserted).toMatchObject({
      user_id: "u",
      campaign_id: "m1",
      type: "activation",
      is_critical: false,
      metadata: { live_imported_count: 2 },
    });
    expect(calls.inserted.body).toContain("2 campaigns");
  });

  it("uses singular copy for a single campaign", async () => {
    const { client, calls } = makeClient({ ...ELIGIBLE, live: [{ meta_campaign_id: "m1", name: "Ellie Pad" }], count: 1 });
    await maybeNudgeActivation(client, "u");
    expect(calls.inserted.title).toBe("You have a campaign Blot hasn't analyzed");
    expect(calls.inserted.body).not.toContain("campaigns");
  });
});
