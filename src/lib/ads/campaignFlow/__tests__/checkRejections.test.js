import { describe, it, expect, vi } from "vitest";
import { recordCheckRejection, CHECK_REJECTIONS_KEY } from "../checkRejections";

function fakeSupabase(metadata = {}) {
  const row = { metadata };
  const chain = {
    select: () => chain, eq: () => chain,
    maybeSingle: async () => ({ data: { metadata: row.metadata }, error: null }),
    update: (patch) => { row.metadata = patch.metadata; return { eq: () => ({ eq: async () => ({ error: null }) }) }; },
  };
  return { from: () => chain, row };
}

/** A rewrite Opus paid for, and why: readable after the turn that caused it is gone. */
describe("recordCheckRejection", () => {
  it("keeps what sent the work back, newest last, capped", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const supabase = fakeSupabase({ [CHECK_REJECTIONS_KEY]: { entries: Array.from({ length: 30 }, (_, i) => ({ tool: "old", at: String(i), errors: ["x"] })) } });
    await recordCheckRejection({ supabase, userId: "u1", conversationId: "c1", tool: "propose_strategy", errors: ["The industry requires Meta's HOUSING category."], nowIso: "t" });
    const { entries } = supabase.row.metadata[CHECK_REJECTIONS_KEY];
    expect(entries).toHaveLength(30);
    expect(entries.at(-1)).toEqual({ tool: "propose_strategy", at: "t", errors: ["The industry requires Meta's HOUSING category."] });
  });

  it("writes nothing when nothing was sent back", async () => {
    const supabase = fakeSupabase({});
    await recordCheckRejection({ supabase, userId: "u1", conversationId: "c1", tool: "propose_ad_angles", errors: [] });
    expect(supabase.row.metadata[CHECK_REJECTIONS_KEY]).toBeUndefined();
  });
});
