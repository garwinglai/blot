import { describe, it, expect } from "vitest";
import { markStrategyBuilt, readStrategyRecord, isAgreed, CAMPAIGN_STRATEGY_KEY } from "../strategyRecord";

/** An in-memory conversations row that mergeConversationKey can read and write. */
function fakeSupabase(metadata = {}) {
  const row = { metadata };
  const chain = {
    select: () => chain, eq: () => chain,
    maybeSingle: async () => ({ data: { metadata: row.metadata }, error: null }),
    update: (patch) => { row.metadata = patch.metadata; return { eq: () => ({ eq: async () => ({ error: null }) }) }; },
  };
  return { from: () => chain, row };
}

const NOW = "2026-09-14T12:00:00.000Z";
const agreed = { version: 2, product_id: "p1", current: 2, versions: [{ n: 1 }, { n: 2 }], agreed_at: "t", agreed_version: 2, agreed_owner_said: "go" };

describe("markStrategyBuilt", () => {
  it("stamps the plan and the version it built, keeping the agreement", async () => {
    const supabase = fakeSupabase({ [CAMPAIGN_STRATEGY_KEY]: agreed, other: { kept: true } });
    const conversation = { metadata: supabase.row.metadata };
    await markStrategyBuilt({ supabase, userId: "u1", conversationId: "c1", conversation, planId: "plan-1", nowIso: NOW });

    const record = readStrategyRecord(conversation, { productId: "p1" });
    expect(record).toMatchObject({ built_plan_id: "plan-1", built_at: NOW, built_version: 2 });
    expect(isAgreed(record)).toBe(true);
    expect(supabase.row.metadata.other).toEqual({ kept: true });
  });

  it("writes nothing without a strategy or a plan", async () => {
    const empty = fakeSupabase({});
    expect((await markStrategyBuilt({ supabase: empty, userId: "u1", conversationId: "c1", planId: "plan-1" })).persisted).toBe(false);
    const noPlan = fakeSupabase({ [CAMPAIGN_STRATEGY_KEY]: agreed });
    expect((await markStrategyBuilt({ supabase: noPlan, userId: "u1", conversationId: "c1", planId: null })).persisted).toBe(false);
  });
});
