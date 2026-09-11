import { describe, it, expect } from "vitest";
import { recordAngles, findDuplicateAngles, normalizeAngles } from "../recordAngles";
import { readStrategy, fieldValue, wasAgreed } from "../readStrategy";
import { CAMPAIGN_STRATEGY_KEY } from "../strategyShape";

const P = "p1";
const ARGS = { userId: "u1", conversationId: "c1" };

function sb(initialMeta = {}) {
  const state = { metadata: { ...initialMeta } };
  const api = {
    from() { return api; },
    select() { return api; },
    eq() { return api; },
    maybeSingle() { return Promise.resolve({ data: { metadata: state.metadata }, error: null }); },
    update(patch) {
      state.metadata = patch.metadata;
      return { eq: () => ({ eq: () => Promise.resolve({ error: null }) }) };
    },
  };
  return { api, state };
}

const angle = (over = {}) => ({
  label: "Agency-grade without the fee",
  buyer_reason: "an agency costs 40% of what they spend",
  angle_strategy: "cost_value",
  awareness: "solution_aware",
  ...over,
});

describe("findDuplicateAngles", () => {
  it("catches two angles attacking the same motivation", () => {
    // ⚠️ The guard that was deleted with the gated tool trio and never re-added. Live
    // 2026-09-10 Blot shipped two agency-price angles and annotated the second "Harder on
    // the number than the first agency angle" — it knew, and shipped both.
    const clashes = findDuplicateAngles([
      angle(),
      angle({ label: "Cheaper than an agency", buyer_reason: "they hate the retainer" }),
    ]);
    expect(clashes).toHaveLength(1);
    expect(clashes[0].on).toBe("angle_strategy");
  });

  it("catches one reason worded two ways", () => {
    // Different strategy labels, same argument. That cohort tests one hypothesis twice.
    const clashes = findDuplicateAngles([
      angle({ angle_strategy: "pain", buyer_reason: "an agency costs 40% of what they spend" }),
      angle({ angle_strategy: "identity", buyer_reason: "an agency costs 40% of their spend" }),
    ]);
    expect(clashes).toHaveLength(1);
    expect(clashes[0].on).toBe("buyer_reason");
  });

  it("passes a genuinely distinct set", () => {
    expect(findDuplicateAngles([
      angle(),
      angle({ label: "Stop re-briefing", buyer_reason: "they re-explain the business every month", angle_strategy: "effort_saving" }),
      angle({ label: "See what is working", buyer_reason: "they cannot tell which ad earned the sale", angle_strategy: "objection" }),
    ])).toEqual([]);
  });

  it("does not call two short reasons identical just because they are short", () => {
    expect(findDuplicateAngles([
      angle({ angle_strategy: "pain", buyer_reason: "wasted ad spend" }),
      angle({ angle_strategy: "urgency", buyer_reason: "slow campaign setup" }),
    ])).toEqual([]);
  });
});

describe("normalizeAngles", () => {
  it("keeps the thesis slot only when it names a real one", () => {
    expect(normalizeAngles([angle({ thesis_slot: "believes" })])[0].thesis_slot).toBe("believes");
    expect(normalizeAngles([angle({ thesis_slot: "vibes" })])[0].thesis_slot).toBeNull();
  });

  it("drops an entry with no label rather than recording a blank angle", () => {
    expect(normalizeAngles([angle(), { buyer_reason: "x" }])).toHaveLength(1);
  });
});

describe("recordAngles", () => {
  const withThesis = { hasThesis: true };

  it("records the set and settles the field", async () => {
    const { api, state } = sb();
    const res = await recordAngles({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      angles: [angle(), angle({ label: "Stop re-briefing", buyer_reason: "they re-explain the business monthly", angle_strategy: "effort_saving" })],
      ownerSaid: "sounds good", ...withThesis,
    });
    expect(res.recorded).toBe(true);

    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldValue(doc, "angles")).toHaveLength(2);
    expect(wasAgreed(doc, "angles")).toBe(true);
  });

  /**
   * ⚠️ THE ORDERING, MADE STRUCTURAL. Live 2026-09-11 the angles arrived four minutes
   * BEFORE the buyer thesis was settled, because the guidance said to do both in one
   * message and Blot wrote the prose half and skipped the tool.
   */
  it("refuses angles written before anyone decided who the buyer is", async () => {
    const { api, state } = sb();
    const res = await recordAngles({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      angles: [angle()], hasThesis: false,
    });
    expect(res.recorded).toBe(false);
    expect(res.reason).toBe("no_thesis");
    // And nothing was written, so the rung stays open rather than closing on a half-decision.
    expect(state.metadata[CAMPAIGN_STRATEGY_KEY]).toBeUndefined();
  });

  it("refuses a set that tests one idea twice, and says which two", async () => {
    const { api, state } = sb();
    const res = await recordAngles({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      angles: [angle(), angle({ label: "Cheaper than an agency" })], ...withThesis,
    });
    expect(res.recorded).toBe(false);
    expect(res.reason).toBe("duplicate_angles");
    expect(res.clashes[0].on).toBe("angle_strategy");
    expect(state.metadata[CAMPAIGN_STRATEGY_KEY]).toBeUndefined();
  });

  it("refuses an empty set", async () => {
    const { api } = sb();
    expect((await recordAngles({
      supabase: api, ...ARGS, conversation: {}, productId: P, angles: [], ...withThesis,
    })).reason).toBe("no_angles");
  });
});
