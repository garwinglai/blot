/**
 * Tests for asset-mention persistence — the chain that carries
 * #-mentioned asset UUIDs from chat → working_draft.user_inputs.asset_ids
 * → plan_data.asset_ids → creative phase.
 *
 * Covers:
 *   - normalizeAssetMentions: tolerates bare strings, {id} objects,
 *     drops empty/garbage entries
 *   - mergeAssetMentions: pure, dedupes, preserves order, caps at 20
 *   - composePrefilled: accumulates asset_ids alongside product
 *   - persistAssetMentions: skips when there's no working_draft, writes
 *     when new assets arrive, no-ops when nothing changed
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  normalizeAssetMentions,
  mergeAssetMentions,
  composePrefilled,
  persistAssetMentions,
  isFieldFilled,
} from "../stateHelpers";

describe("normalizeAssetMentions", () => {
  it("returns [] for non-arrays", () => {
    expect(normalizeAssetMentions(null)).toEqual([]);
    expect(normalizeAssetMentions(undefined)).toEqual([]);
    expect(normalizeAssetMentions("not-an-array")).toEqual([]);
  });

  it("passes through bare string ids", () => {
    expect(normalizeAssetMentions(["a", "b", "c"])).toEqual(["a", "b", "c"]);
  });

  it("unwraps {id} objects (legacy annotation callers)", () => {
    expect(
      normalizeAssetMentions([{ id: "a" }, { id: "b", title: "irrelevant" }]),
    ).toEqual(["a", "b"]);
  });

  it("tolerates mixed shapes in one list", () => {
    expect(
      normalizeAssetMentions(["a", { id: "b" }, "c"]),
    ).toEqual(["a", "b", "c"]);
  });

  it("drops empties, null, and trims whitespace", () => {
    expect(
      normalizeAssetMentions(["a", "", null, undefined, "  b  ", { id: "" }]),
    ).toEqual(["a", "b"]);
  });
});

describe("mergeAssetMentions", () => {
  it("returns existing array unchanged when no new mentions", () => {
    const out = mergeAssetMentions(["a"], []);
    expect(out).toEqual({ merged: ["a"], changed: false });
  });

  it("accepts undefined existing as empty", () => {
    const out = mergeAssetMentions(undefined, ["a"]);
    expect(out).toEqual({ merged: ["a"], changed: true });
  });

  it("dedupes against existing (no change when all already present)", () => {
    const out = mergeAssetMentions(["a", "b"], ["a", "b"]);
    expect(out.changed).toBe(false);
    expect(out.merged).toEqual(["a", "b"]);
  });

  it("appends only new ids, preserves order", () => {
    const out = mergeAssetMentions(["a"], ["b", "a", "c"]);
    expect(out.changed).toBe(true);
    expect(out.merged).toEqual(["a", "b", "c"]);
  });

  it("caps at 20 ids — drops oldest first", () => {
    const existing = Array.from({ length: 20 }, (_, i) => `id${i}`);
    const out = mergeAssetMentions(existing, ["new"]);
    expect(out.changed).toBe(true);
    expect(out.merged).toHaveLength(20);
    expect(out.merged[19]).toBe("new");
    expect(out.merged[0]).toBe("id1"); // id0 evicted
  });

  it("dedupes within incoming list", () => {
    const out = mergeAssetMentions([], ["a", "a", "b"]);
    expect(out.merged).toEqual(["a", "b"]);
  });

  it("does not mutate the input arrays", () => {
    const existing = ["a"];
    const incoming = ["b"];
    const before = { existing: [...existing], incoming: [...incoming] };
    mergeAssetMentions(existing, incoming);
    expect(existing).toEqual(before.existing);
    expect(incoming).toEqual(before.incoming);
  });

  it("normalizes incoming object shapes", () => {
    const out = mergeAssetMentions([], [{ id: "a" }, { id: "b" }]);
    expect(out.merged).toEqual(["a", "b"]);
  });
});

describe("composePrefilled — asset_ids accumulation", () => {
  it("captures mentions.assets onto a fresh draft", () => {
    const out = composePrefilled(null, {
      mentions: { products: [], assets: ["a", "b"] },
    });
    expect(out.user_inputs.asset_ids).toEqual(["a", "b"]);
  });

  it("accumulates across multiple calls without duplicating", () => {
    const first = composePrefilled(null, {
      mentions: { assets: ["a", "b"] },
    });
    const second = composePrefilled(first, {
      mentions: { assets: ["b", "c"] },
    });
    expect(second.user_inputs.asset_ids).toEqual(["a", "b", "c"]);
  });

  it("captures product mention and asset mentions in one call", () => {
    const out = composePrefilled(null, {
      mentions: { products: ["p1"], assets: ["a"] },
    });
    expect(out.user_inputs.product_id_choice).toBe("p1");
    expect(out.user_inputs.asset_ids).toEqual(["a"]);
  });

  it("is a no-op when no asset or product mentions and no existing draft", () => {
    const out = composePrefilled(null, { mentions: {} });
    // returns a default empty draft (advanceWorkingDraft(null, {}))
    expect(out.user_inputs).toEqual({});
  });

  it("does not overwrite user-confirmed product_id_choice", () => {
    const draft = {
      user_inputs: { product_id_choice: "user-picked" },
    };
    const out = composePrefilled(draft, {
      mentions: { products: ["different-p"], assets: ["a"] },
    });
    expect(out.user_inputs.product_id_choice).toBe("user-picked");
    expect(out.user_inputs.asset_ids).toEqual(["a"]);
  });
});

describe("INTAKE_FIELDS.asset_ids isFilled gate", () => {
  it("is false when no asset_ids", () => {
    expect(isFieldFilled("asset_ids", {})).toBe(false);
    expect(isFieldFilled("asset_ids", { asset_ids: [] })).toBe(false);
  });
  it("is true when at least one asset_id present", () => {
    expect(isFieldFilled("asset_ids", { asset_ids: ["a"] })).toBe(true);
  });
});

describe("persistAssetMentions", () => {
  let supabase;
  let updateCall;

  beforeEach(() => {
    updateCall = null;
    // Minimal Supabase mock — chainable enough for read + write.
    supabase = {
      from: vi.fn(() => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: { metadata: supabase._currentMeta },
                  error: null,
                }),
            }),
          }),
        }),
        update: (payload) => ({
          eq: () => ({
            eq: () => {
              updateCall = payload;
              return Promise.resolve({ error: null });
            },
          }),
        }),
      })),
      _currentMeta: {},
    };
  });

  it("skips when there's no working_draft", async () => {
    supabase._currentMeta = {};
    const conversation = { id: "c1", metadata: {} };
    const out = await persistAssetMentions({
      supabase,
      userId: "u1",
      conversationId: "c1",
      conversation,
      mentions: { assets: ["a"] },
    });
    expect(out.persisted).toBe(false);
    expect(out.skipped).toBe("no_working_draft");
    expect(updateCall).toBeNull();
  });

  it("skips when no asset mentions on this turn", async () => {
    supabase._currentMeta = {
      working_draft: { user_inputs: { asset_ids: ["a"] } },
    };
    const out = await persistAssetMentions({
      supabase,
      userId: "u1",
      conversationId: "c1",
      conversation: { id: "c1", metadata: supabase._currentMeta },
      mentions: { assets: [] },
    });
    expect(out.persisted).toBe(false);
    expect(out.skipped).toBe("no_mentions");
  });

  it("skips when all incoming assets already in draft", async () => {
    supabase._currentMeta = {
      working_draft: { user_inputs: { asset_ids: ["a", "b"] } },
    };
    const out = await persistAssetMentions({
      supabase,
      userId: "u1",
      conversationId: "c1",
      conversation: { id: "c1", metadata: supabase._currentMeta },
      mentions: { assets: ["a", "b"] },
    });
    expect(out.persisted).toBe(false);
    expect(out.skipped).toBe("no_change");
  });

  it("writes new asset_ids and mirrors onto in-memory conversation", async () => {
    supabase._currentMeta = {
      campaign_id: "cmp",
      working_draft: { user_inputs: { asset_ids: ["a"] } },
    };
    const conversation = { id: "c1", metadata: supabase._currentMeta };
    const out = await persistAssetMentions({
      supabase,
      userId: "u1",
      conversationId: "c1",
      conversation,
      mentions: { assets: ["a", "b"] },
    });
    expect(out.persisted).toBe(true);
    expect(out.count).toBe(2);
    expect(updateCall.metadata.working_draft.user_inputs.asset_ids).toEqual(["a", "b"]);
    // Sibling metadata preserved.
    expect(updateCall.metadata.campaign_id).toBe("cmp");
    // In-memory conversation mirrors the new metadata.
    expect(conversation.metadata.working_draft.user_inputs.asset_ids).toEqual(["a", "b"]);
  });

  it("re-merges against fresh state in case of parallel writes", async () => {
    // Stale in-memory conversation says ["a"]; DB already advanced to ["a", "x"].
    supabase._currentMeta = {
      working_draft: { user_inputs: { asset_ids: ["a", "x"] } },
    };
    const conversation = {
      id: "c1",
      metadata: { working_draft: { user_inputs: { asset_ids: ["a"] } } },
    };
    const out = await persistAssetMentions({
      supabase,
      userId: "u1",
      conversationId: "c1",
      conversation,
      mentions: { assets: ["b"] },
    });
    expect(out.persisted).toBe(true);
    expect(updateCall.metadata.working_draft.user_inputs.asset_ids).toEqual(["a", "x", "b"]);
  });
});
