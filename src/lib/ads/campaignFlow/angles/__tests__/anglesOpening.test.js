/**
 * `opening` is Blot's own prose at the ads step, and it is a RECORD field.
 *
 * ⚠️ A FIELD THE TOOL ACCEPTS BUT NEVER PASSES ON IS INVISIBLE. The message the owner
 * reads is assembled from the record, so the only way Blot's words reach them is by being
 * stored — schema → tool execute → persistAnglesVersion → version. Every link is a plain
 * object spread and a dropped one fails silently: the document just renders with no lead,
 * and no test that reads the schema or the renderer alone would notice.
 */
import { describe, it, expect } from "vitest";
import { anglesInputSchema } from "../anglesSchema";
import { persistAnglesVersion, currentAngles } from "../anglesRecord";
import { renderAdsDocument } from "../../prompt/renderAdsDocument";

const ad = {
  angle: "Hands off", angle_strategy: "time_saving", buyer_reason: "no time", awareness: "solution_aware",
  hook: "h", primary_text: "p", headline: "d", description: "x",
  creative_source: "generate", asset_id: null, from_owner: false, picture_direction: "",
};

/** A conversations row mergeConversationKey can read and write. */
function fakeSupabase() {
  const row = { metadata: {} };
  const chain = {
    select: () => chain, eq: () => chain,
    maybeSingle: async () => ({ data: { metadata: row.metadata }, error: null }),
    update: (patch) => { row.metadata = patch.metadata; return { eq: () => ({ eq: async () => ({ error: null }) }) }; },
  };
  return { from: () => chain, row };
}

describe("Blot's own words at the ads step", () => {
  it("is a field the tool must be given", () => {
    const parsed = anglesInputSchema.safeParse({ ads: [ad], change_summary: null });
    expect(parsed.success, "opening is required").toBe(false);
  });

  it("survives the whole way to the message the owner reads", async () => {
    const supabase = fakeSupabase();
    const conversation = { metadata: supabase.row.metadata };
    await persistAnglesVersion({
      supabase, userId: "u1", conversationId: "c1", conversation, productId: "p1",
      ads: [ad], drafts: {}, opening: "You sell to founders who run their own ads.", changeSummary: null,
    });

    expect(currentAngles(supabase.row.metadata.campaign_angles).opening)
      .toBe("You sell to founders who run their own ads.");
    expect(renderAdsDocument({ angles: supabase.row.metadata.campaign_angles }))
      .toContain("You sell to founders who run their own ads.");
  });
});
