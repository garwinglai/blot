/**
 * The active-product anchor, and the fork that used to drop it.
 *
 * ⚠️ THE BUG THIS PINS WAS INVISIBLE FROM WHERE IT HURT. "Create a campaign for @Ellie Pad" hit the
 * build-method fork, which runs INSTEAD of runBlot. It stored the mention on the message row and
 * nothing else, so every later turn ("go ahead", "sounds good") resolved no product, the plan came
 * out with `product_focus: null`, and the pre-launch landing-page read had no URL to open. What the
 * owner SAW was a missing page analysis — three layers away from the cause, and in a feature that
 * was working correctly.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { resolveTurnProductAnchor, extractMentionIds } from "../activeProductAnchor";

const P1 = "066806ab-54ab-4c86-afa7-05057a2920ff";
const P2 = "11111111-2222-3333-4444-555555555555";

describe("which product a turn anchors on", () => {
  it("anchors the one product the turn names", () => {
    expect(resolveTurnProductAnchor({ products: [P1] })).toBe(P1);
  });

  // "@A or @B?" is a comparison. Anchoring the first would lock the conversation onto a product the
  // owner was still choosing between, then build for it three turns later without ever saying so.
  it("anchors nothing when the turn names two — that is a comparison, not a choice", () => {
    expect(resolveTurnProductAnchor({ products: [P1, P2] })).toBeNull();
  });

  it("anchors nothing when the turn names none, leaving any existing anchor in place", () => {
    expect(resolveTurnProductAnchor({})).toBeNull();
    expect(resolveTurnProductAnchor(null)).toBeNull();
    expect(resolveTurnProductAnchor({ products: [] })).toBeNull();
  });

  // The client writes bare strings; older annotation paths wrote {id, title}.
  it("reads both mention shapes", () => {
    expect(resolveTurnProductAnchor({ products: [{ id: P1, title: "Ellie Pad" }] })).toBe(P1);
    expect(extractMentionIds([P1, { id: P2 }, null, {}])).toEqual([P1, P2]);
  });
});

describe("the build-method fork persists the anchor it promised to carry", () => {
  let updated;
  const supabase = () => ({
    from(table) {
      if (table === "chat_messages") {
        return {
          insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: null }) }) }),
        };
      }
      return {
        update(payload) {
          updated = payload;
          return { eq: () => ({ eq: () => Promise.resolve({ error: null }) }) };
        },
      };
    },
  });

  const run = async (mentions, conversationMetadata = {}) => {
    updated = null;
    const { runBuildMethodChoiceTrigger } = await import("../syntheticTriggers/buildMethodChoice");
    await runBuildMethodChoiceTrigger({
      controller: { enqueue: () => {}, close: () => {} },
      encoder: new TextEncoder(),
      supabase: supabase(),
      userId: "u1",
      conversationId: "c1",
      content: "Create a campaign for @Ellie Pad",
      mentions,
      conversationMetadata,
    });
    return updated;
  };

  beforeEach(() => { vi.useRealTimers(); });

  it("writes active_product_id when the turn names one product", async () => {
    const payload = await run({ products: [P1] });
    expect(payload.metadata.active_product_id).toBe(P1);
  });

  // Without this the fork's own guard breaks and the card is asked again every turn.
  it("still marks the question as asked", async () => {
    const payload = await run({ products: [P1] });
    expect(payload.metadata.build_method).toBeTruthy();
    expect(payload.metadata.build_method.choice).toBeNull();
  });

  it("merges into existing metadata rather than replacing it", async () => {
    const payload = await run({ products: [P1] }, { economics_pin: { keep: true }, mode: "plan" });
    expect(payload.metadata.economics_pin).toEqual({ keep: true });
    expect(payload.metadata.mode).toBe("plan");
  });

  it("leaves the key absent when the turn names no product, so nothing is clobbered", async () => {
    const payload = await run({});
    expect(payload.metadata).not.toHaveProperty("active_product_id");
  });

  it("does not anchor an ambiguous two-product turn", async () => {
    const payload = await run({ products: [P1, P2] });
    expect(payload.metadata).not.toHaveProperty("active_product_id");
  });
});
