import { describe, it, expect, vi, beforeEach } from "vitest";

const runDeltaPollMock = vi.fn();
const persistMock = vi.fn();
vi.mock("@/lib/ai/agents/strategist/metaDeltaPoll", () => ({
  runDeltaPoll: (...a) => runDeltaPollMock(...a),
}));
vi.mock("@/lib/ai/agents/strategist/contextCache", () => ({
  persistCacheUpdates: (...a) => persistMock(...a),
}));

import { createRefreshMetaDataTool } from "../tools/refreshMetaData";

function buildSupabase({ integration = null, conversationMeta = null } = {}) {
  // user_integrations: select.eq.eq.eq.not.maybeSingle
  // conversations:     select.eq.eq.maybeSingle
  // Build a chainable proxy that supports either path.
  function chain(resultBuilder) {
    const obj = {
      eq: () => obj,
      not: () => obj,
      maybeSingle: async () => ({ data: resultBuilder(), error: null }),
    };
    return obj;
  }
  return {
    from: (table) => ({
      select: () => {
        if (table === "user_integrations") return chain(() => integration);
        if (table === "conversations") return chain(() => ({ metadata: conversationMeta }));
        return chain(() => null);
      },
    }),
  };
}

describe("createRefreshMetaDataTool", () => {
  beforeEach(() => {
    runDeltaPollMock.mockReset();
    persistMock.mockReset();
  });

  it("returns no_meta_connection when integration missing", async () => {
    const tool = createRefreshMetaDataTool({
      supabase: buildSupabase({ integration: null }),
      userId: "u1", conversationId: "c1",
    });
    const r = await tool.execute({ user_mentioned_change: "I paused my campaign" });
    expect(r.ok).toBe(false);
    expect(r.error).toBe("no_meta_connection");
  });

  it("returns refreshed=false when delta poll detects no changes", async () => {
    runDeltaPollMock.mockResolvedValueOnce({ skipped: false, changed: false, changed_counts: { campaigns: 0, adsets: 0, ads: 0 } });
    const tool = createRefreshMetaDataTool({
      supabase: buildSupabase({ integration: { access_token: "tok", ad_account_id: "act_1" }, conversationMeta: {} }),
      userId: "u1", conversationId: "c1",
    });
    const r = await tool.execute({ user_mentioned_change: "Did anything change?" });
    expect(r.ok).toBe(true);
    expect(r.refreshed).toBe(false);
    expect(r.message).toMatch(/Nothing structural/);
  });

  it("returns refreshed=true with summary when changes detected", async () => {
    // Mock writes to the cacheUpdates bag (real runDeltaPoll does this for
    // bookmark advance + cache invalidation). Without a write, persist
    // wouldn't be called because cacheUpdates would be empty.
    runDeltaPollMock.mockImplementationOnce(async ({ cacheUpdates }) => {
      cacheUpdates.meta_relevance = null;
      cacheUpdates.meta_bookmarks = { campaigns_updated_at_unix_s: 1, adsets_updated_at_unix_s: 2, ads_updated_at_unix_s: 3 };
      return {
        skipped: false, changed: true,
        changed_counts: { campaigns: 1, adsets: 2, ads: 3 },
        bookmarks_updated: { campaigns_updated_at_unix_s: 1, adsets_updated_at_unix_s: 2, ads_updated_at_unix_s: 3 },
      };
    });
    const tool = createRefreshMetaDataTool({
      supabase: buildSupabase({ integration: { access_token: "tok", ad_account_id: "act_1" }, conversationMeta: {} }),
      userId: "u1", conversationId: "c1",
    });
    const r = await tool.execute({ user_mentioned_change: "I added a new ad set" });
    expect(r.ok).toBe(true);
    expect(r.refreshed).toBe(true);
    expect(r.changes_summary).toEqual({ campaigns: 1, adsets: 2, ads: 3 });
    expect(persistMock).toHaveBeenCalledOnce();
  });

  it("returns ok:true with skipped reason when delta poll skips", async () => {
    runDeltaPollMock.mockResolvedValueOnce({ skipped: true, reason: "all_levels_failed", changed: false });
    const tool = createRefreshMetaDataTool({
      supabase: buildSupabase({ integration: { access_token: "tok", ad_account_id: "act_1" }, conversationMeta: {} }),
      userId: "u1", conversationId: "c1",
    });
    const r = await tool.execute({ user_mentioned_change: "x" });
    expect(r.ok).toBe(true);
    expect(r.refreshed).toBe(false);
    expect(r.reason).toBe("all_levels_failed");
  });

  it("handles thrown error gracefully", async () => {
    runDeltaPollMock.mockRejectedValueOnce(new Error("boom"));
    const tool = createRefreshMetaDataTool({
      supabase: buildSupabase({ integration: { access_token: "tok", ad_account_id: "act_1" }, conversationMeta: {} }),
      userId: "u1", conversationId: "c1",
    });
    const r = await tool.execute({ user_mentioned_change: "x" });
    expect(r.ok).toBe(false);
    expect(r.error).toBe("tool_error");
    expect(r.message).toMatch(/boom/);
  });

  it("returns missing_context when ctx is incomplete", async () => {
    const tool = createRefreshMetaDataTool({}); // empty ctx
    const r = await tool.execute({ user_mentioned_change: "x" });
    expect(r.ok).toBe(false);
    expect(r.error).toBe("missing_context");
  });
});
