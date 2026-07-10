import { describe, it, expect } from "vitest";
import { notifyStaleAnalysis } from "../notifyStaleAnalysis";

// Stub client: the dedup query (select→eq×3→gte→limit) resolves to { data: recent };
// insert captures the row. The select chain is awaitable at .limit().
function makeClient({ recent = [] } = {}) {
  const calls = { inserted: null };
  const chain = {
    select: () => chain,
    eq: () => chain,
    gte: () => chain,
    limit: () => Promise.resolve({ data: recent, error: null }),
    insert: (row) => {
      calls.inserted = row;
      return Promise.resolve({ error: null });
    },
  };
  return { client: { from: () => chain }, calls };
}

const ARGS = { userId: "u", campaignId: "cmp", campaignName: "Ellie Pad", daysSince: 9, now: new Date("2026-07-10T00:00:00Z") };

describe("notifyStaleAnalysis", () => {
  it("no-ops without a user or campaign", async () => {
    const { client } = makeClient();
    expect(await notifyStaleAnalysis(client, { ...ARGS, userId: null })).toEqual({ created: 0 });
    expect(await notifyStaleAnalysis(client, { ...ARGS, campaignId: null })).toEqual({ created: 0 });
  });

  it("snoozes when a recent stale nudge already exists", async () => {
    const { client, calls } = makeClient({ recent: [{ id: "n1" }] });
    const res = await notifyStaleAnalysis(client, ARGS);
    expect(res).toEqual({ created: 0 });
    expect(calls.inserted).toBeNull();
  });

  it("inserts a pointer nudge when none recent", async () => {
    const { client, calls } = makeClient({ recent: [] });
    const res = await notifyStaleAnalysis(client, ARGS);
    expect(res).toEqual({ created: 1 });
    expect(calls.inserted).toMatchObject({
      user_id: "u",
      campaign_id: "cmp",
      type: "stale_analysis",
      is_critical: false,
      metadata: { campaign_name: "Ellie Pad", days_since: 9 },
    });
    // Pointer body names the staleness in plain language.
    expect(calls.inserted.body).toContain("9 days");
  });
});
