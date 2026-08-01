import { describe, it, expect, vi } from "vitest";
import { persistSharedAssetIds, _mergeSharedIds } from "../persistSharedAssetIds";

const V = "b486cf99-f8b7-42a7-b082-be730606fbc4";
const I = "c682afe7-f450-44ee-a3cd-b1d7d49161e7";

describe("_mergeSharedIds", () => {
  it("dedupes and preserves order", () => {
    expect(_mergeSharedIds([V], [V, I])).toEqual({ merged: [V, I], changed: true });
  });
  it("reports no change when nothing new", () => {
    expect(_mergeSharedIds([V, I], [V])).toEqual({ merged: [V, I], changed: false });
  });
  it("accepts bare strings and {id}/{assetId} objects", () => {
    expect(_mergeSharedIds([], [{ id: V }, { assetId: I }]).merged).toEqual([V, I]);
  });
});

describe("persistSharedAssetIds", () => {
  function supa(freshMeta, capture) {
    const q = {
      select: () => q,
      eq: () => q,
      maybeSingle: () => Promise.resolve({ data: { metadata: freshMeta } }),
      update: (payload) => { capture.payload = payload; return q; },
    };
    // update().eq().eq() resolves to { error: null }
    q.eq = () => q;
    q.update = (payload) => { capture.payload = payload; return { eq: () => ({ eq: () => Promise.resolve({ error: null }) }) }; };
    q.select = () => ({ eq: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { metadata: freshMeta } }) }) }) });
    return { from: () => q };
  }

  it("writes a new shared_asset_ids array and mirrors it in-memory", async () => {
    const capture = {};
    const conversation = { metadata: {} };
    const supabase = supa({ working_draft: { keep: true } }, capture);
    const res = await persistSharedAssetIds({
      supabase, userId: "u1", conversationId: "c1", conversation, assetIds: [V],
    });
    expect(res.persisted).toBe(true);
    // Preserves other metadata (working_draft) and adds shared_asset_ids.
    expect(capture.payload.metadata.working_draft).toEqual({ keep: true });
    expect(capture.payload.metadata.shared_asset_ids).toEqual([V]);
    expect(conversation.metadata.shared_asset_ids).toEqual([V]); // mirrored
  });

  it("no-ops when the id is already stored (no DB write)", async () => {
    const conversation = { metadata: { shared_asset_ids: [V] } };
    const fromSpy = vi.fn();
    const supabase = { from: fromSpy };
    const res = await persistSharedAssetIds({
      supabase, userId: "u1", conversationId: "c1", conversation, assetIds: [V],
    });
    expect(res.persisted).toBe(false);
    expect(fromSpy).not.toHaveBeenCalled();
  });

  it("no-ops on empty input or missing args", async () => {
    expect((await persistSharedAssetIds({ supabase: {}, userId: "u", conversationId: "c", assetIds: [] })).persisted).toBe(false);
    expect((await persistSharedAssetIds({ assetIds: [V] })).persisted).toBe(false);
  });
});
