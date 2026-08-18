import { describe, it, expect, vi } from "vitest";
import {
  readExcusedImages,
  persistExcusedImages,
  EXCUSED_IMAGES_KEY,
} from "../excusedSharedImages";

const LUMI = "bd0caef5-7e48-4f4a-8d10-846747a4f462";
const BLOT = "6796b3a8-57d9-4482-a672-62eadeb35d60";

/** Minimal supabase double for the fresh-read-then-write pattern. */
function fakeSupabase(startingMeta, { readFails = false, writeFails = false } = {}) {
  const state = { meta: startingMeta };
  const update = vi.fn((patch) => {
    if (!writeFails) state.meta = patch.metadata;
    return {
      eq: () => ({ eq: () => ({ error: writeFails ? { message: "denied" } : null }) }),
    };
  });
  return {
    state,
    update,
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () =>
              readFails ? { data: null, error: { message: "gone" } } : { data: { metadata: state.meta }, error: null },
          }),
        }),
      }),
      update,
    }),
  };
}

const args = (supabase, conversation) => ({
  supabase, userId: "u1", conversationId: "c1", conversation,
});

describe("readExcusedImages", () => {
  it("reads back what was recorded", () => {
    const conversation = { metadata: { [EXCUSED_IMAGES_KEY]: { asset_ids: [LUMI] } } };
    expect(readExcusedImages(conversation).has(LUMI)).toBe(true);
  });

  it("is empty for a conversation that has never excused anything", () => {
    expect(readExcusedImages({ metadata: {} }).size).toBe(0);
    expect(readExcusedImages(null).size).toBe(0);
  });

  it("ignores a malformed record rather than trusting it", () => {
    expect(readExcusedImages({ metadata: { [EXCUSED_IMAGES_KEY]: { asset_ids: "nope" } } }).size).toBe(0);
    expect(readExcusedImages({ metadata: { [EXCUSED_IMAGES_KEY]: { asset_ids: [null, 7, LUMI] } } }).size).toBe(1);
  });
});

describe("persistExcusedImages", () => {
  it("records the decision so the same question is never asked twice", async () => {
    const conversation = { metadata: {} };
    const supabase = fakeSupabase({});
    const result = await persistExcusedImages({ ...args(supabase, conversation), assetIds: [LUMI] });

    expect(result.persisted).toBe(true);
    expect(readExcusedImages(conversation).has(LUMI)).toBe(true);
    expect(supabase.state.meta[EXCUSED_IMAGES_KEY].asset_ids).toEqual([LUMI]);
  });

  it("merges with what a parallel turn already wrote, and touches only its own key", async () => {
    const supabase = fakeSupabase({ economics_pin: { objective: "LEADS" }, [EXCUSED_IMAGES_KEY]: { asset_ids: [LUMI] } });
    await persistExcusedImages({ ...args(supabase, { metadata: {} }), assetIds: [BLOT] });

    expect(supabase.state.meta[EXCUSED_IMAGES_KEY].asset_ids).toEqual([LUMI, BLOT]);
    expect(supabase.state.meta.economics_pin).toEqual({ objective: "LEADS" });
  });

  it("does not rewrite the row when nothing is new", async () => {
    const supabase = fakeSupabase({ [EXCUSED_IMAGES_KEY]: { asset_ids: [LUMI] } });
    const result = await persistExcusedImages({ ...args(supabase, { metadata: {} }), assetIds: [LUMI] });

    expect(result).toEqual({ persisted: false, skipped: "no_change" });
    expect(supabase.update).not.toHaveBeenCalled();
  });

  it("reports failure instead of throwing, so a lost note never costs the turn", async () => {
    const readErr = await persistExcusedImages({
      ...args(fakeSupabase({}, { readFails: true }), { metadata: {} }), assetIds: [LUMI],
    });
    expect(readErr).toEqual({ persisted: false, skipped: "fresh_read_failed" });

    const writeErr = await persistExcusedImages({
      ...args(fakeSupabase({}, { writeFails: true }), { metadata: {} }), assetIds: [LUMI],
    });
    expect(writeErr).toEqual({ persisted: false, skipped: "write_failed" });
  });

  it("skips empty and malformed input", async () => {
    const supabase = fakeSupabase({});
    expect(await persistExcusedImages({ ...args(supabase, {}), assetIds: [] }))
      .toEqual({ persisted: false, skipped: "nothing_to_add" });
    expect(await persistExcusedImages({ ...args(null, {}), assetIds: [LUMI] }))
      .toEqual({ persisted: false, skipped: "missing_args" });
  });
});
