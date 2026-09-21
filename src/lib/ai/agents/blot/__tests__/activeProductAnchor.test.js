/**
 * The active-product anchor: which product a turn is about.
 *
 * ⚠️ THE BUG THIS PINS WAS INVISIBLE FROM WHERE IT HURT. "Create a campaign for @Ellie Pad" used to
 * hit the build-method fork, which ran INSTEAD of runBlot. It stored the mention on the message row
 * and nothing else, so every later turn ("go ahead", "sounds good") resolved no product, the plan
 * came out with `product_focus: null`, and the pre-launch landing-page read had no URL to open. What
 * the owner SAW was a missing page analysis — three layers away from the cause, and in a feature
 * that was working correctly.
 *
 * That fork is gone: a campaign asked for in chat goes straight to runBlot, which anchors on every
 * turn it handles. The rule below is the one both ends share, so it stays pinned here.
 */
import { describe, it, expect } from "vitest";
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
