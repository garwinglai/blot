import { describe, it, expect, vi } from "vitest";
import { buildEconomicsPin, readEconomicsPin, persistEconomicsPin } from "../economicsPin";

const RANGE = { low: 1500, mid: 2100, high: 2800 };

describe("buildEconomicsPin", () => {
  it("returns null without a product in scope", () => {
    expect(buildEconomicsPin({ productId: null, objective: "SALES", projectedCpaCents: 2100, projectedRangeCents: RANGE, engine: "chat" })).toBeNull();
  });

  it("returns null without a usable projection", () => {
    expect(buildEconomicsPin({ productId: "p1", objective: "SALES", projectedCpaCents: 0, projectedRangeCents: RANGE, engine: "chat" })).toBeNull();
    expect(buildEconomicsPin({ productId: "p1", objective: "SALES", projectedCpaCents: 2100, projectedRangeCents: {}, engine: "chat" })).toBeNull();
  });

  it("normalizes the objective and fills a complete range", () => {
    const pin = buildEconomicsPin({
      productId: "p1", objective: "OUTCOME_SALES",
      projectedCpaCents: 2100, projectedRangeCents: { mid: 2100 },
      projectedSource: "layer_0_product_learnings", projectedConfidence: "high",
      engine: "cascade", pinnedAtIso: "2026-07-27T00:00:00.000Z",
    });
    expect(pin.objective).toBe("SALES");
    expect(pin.projected_cpa_range_cents).toEqual({ low: 1680, mid: 2100, high: 2520 });
    expect(pin.engine).toBe("cascade");
    expect(pin.pinned_at).toBe("2026-07-27T00:00:00.000Z");
  });
});

describe("readEconomicsPin", () => {
  const pin = buildEconomicsPin({ productId: "p1", objective: "SALES", projectedCpaCents: 2100, projectedRangeCents: RANGE, engine: "chat", pinnedAtIso: "x" });
  const conversation = { metadata: { economics_pin: pin } };

  it("returns the pin when product + objective match (objective form-agnostic)", () => {
    expect(readEconomicsPin(conversation, { productId: "p1", objective: "OUTCOME_SALES" })).toEqual(pin);
  });

  it("returns null when product differs", () => {
    expect(readEconomicsPin(conversation, { productId: "p2", objective: "SALES" })).toBeNull();
  });

  it("returns null when objective differs", () => {
    expect(readEconomicsPin(conversation, { productId: "p1", objective: "LEADS" })).toBeNull();
  });

  it("returns null when there's no pin", () => {
    expect(readEconomicsPin({ metadata: {} }, { productId: "p1", objective: "SALES" })).toBeNull();
  });
});

describe("persistEconomicsPin", () => {
  it("merges the pin into existing metadata without clobbering siblings", async () => {
    const existing = { working_draft: { keep: true }, strategist_cache: { a: 1 } };
    let written = null;
    const supabase = {
      from: () => ({
        select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { metadata: existing } }) }) }) }),
        update: (payload) => { written = payload; return { eq: () => ({ eq: async () => ({ error: null }) }) }; },
      }),
    };
    const pin = buildEconomicsPin({ productId: "p1", objective: "SALES", projectedCpaCents: 2100, projectedRangeCents: RANGE, engine: "chat", pinnedAtIso: "x" });
    await persistEconomicsPin({ supabase, conversationId: "c1", userId: "u1", pin });
    expect(written.metadata.working_draft).toEqual({ keep: true });
    expect(written.metadata.strategist_cache).toEqual({ a: 1 });
    expect(written.metadata.economics_pin).toEqual(pin);
  });

  it("is a no-op on missing args and never throws", async () => {
    await expect(persistEconomicsPin({ supabase: null, conversationId: "c1", pin: {} })).resolves.toBeUndefined();
  });
});
