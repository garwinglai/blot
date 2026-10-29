import { describe, it, expect } from "vitest";
import { resolveImageCreativeContext } from "../resolveCreativeContext";
import { fakeDraftDb } from "@/lib/ads/cohortDraft/__tests__/fakeDraftDb";

// chat_messages queries end in .limit(); the plan's ads come through the draft store
// (fakeDraftDb), rebuilt per query from `creatives`.
function makeSupabase({ messages = [], creatives = [] }) {
  return {
    from(table) {
      if (table === "chat_messages") {
        const result = { data: messages, error: null };
        const builder = {
          select: () => builder,
          eq: () => builder,
          order: () => builder,
          limit: () => Promise.resolve(result),
          maybeSingle: () => Promise.resolve(result),
        };
        return builder;
      }
      return fakeDraftDb({ drafts: [{ plan_id: "P", user_id: "U", creatives }] }).from(table);
    },
  };
}

const SIGNED = (path, token) => `https://host${path}?token=${token}`;

function ctxWith(supabase, extra = {}) {
  return {
    creativePhase: true,
    creativePhasePlanId: "P",
    supabase,
    userId: "U",
    conversationId: "C",
    activeAdIndex: null,
    ...extra,
  };
}

function priorCreativeMessage(path, adIndex) {
  return {
    metadata: {
      generated_images: [
        {
          id: "e1",
          url: SIGNED(path, "orig"),
          creative_context: {
            plan_id: "P",
            ad_index: adIndex,
            angle: { label: "Speed" },
            copy: { primary_texts: [{ text: "x", length: 1 }], headlines: [{ text: "y", length: 1 }] },
            cta: "Shop now",
          },
        },
      ],
    },
  };
}

const openBox = (ad_index) => ({ ad_index, angle: null, asset_id: null, cta: null, copy: null });

describe("resolveImageCreativeContext — inherit from source", () => {
  it("keeps the edited image on the SAME ad the source was built for", async () => {
    const path = "/storage/v1/object/sign/assets/U/chat-generated/C/ad3.png";
    const supabase = makeSupabase({ messages: [priorCreativeMessage(path, 2)] });
    // The edit tool passes the source URL — possibly re-signed (different token).
    const out = await resolveImageCreativeContext(ctxWith(supabase), SIGNED(path, "resigned"));
    expect(out.ad_index).toBe(2); // inherited, not reset to the first open box
    expect(out.plan_id).toBe("P");
    expect(out.cta).toBe("Shop now"); // full context inherited (copy/angle/cta)
  });

  it("falls back to the focused box when the source has no prior creative", async () => {
    const supabase = makeSupabase({
      messages: [{ metadata: {} }],
      creatives: [openBox(0), openBox(1)],
    });
    const out = await resolveImageCreativeContext(
      ctxWith(supabase, { activeAdIndex: 1 }),
      SIGNED("/storage/v1/object/sign/assets/U/uploads/foreign.png", "t"),
    );
    expect(out.ad_index).toBe(1);
    expect(out.copy).toBeNull(); // minimal context preserves the box's own copy
  });

  it("ignores an inherited context from a different plan", async () => {
    const path = "/storage/v1/object/sign/assets/U/chat-generated/C/ad.png";
    const msg = priorCreativeMessage(path, 5);
    msg.metadata.generated_images[0].creative_context.plan_id = "OTHER";
    const supabase = makeSupabase({ messages: [msg], creatives: [openBox(0)] });
    const out = await resolveImageCreativeContext(ctxWith(supabase), SIGNED(path, "x"));
    expect(out.ad_index).toBe(0); // cross-plan context rejected → fallback
  });

  it("returns null outside the creative phase", async () => {
    const supabase = makeSupabase({});
    const out = await resolveImageCreativeContext(
      ctxWith(supabase, { creativePhase: false }),
      "https://host/x.png",
    );
    expect(out).toBeNull();
  });
});
