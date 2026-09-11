import { describe, it, expect } from "vitest";
import { CAMPAIGN_STRATEGY_KEY, STATUS, SOURCE } from "../strategyShape";
import { applyStrategyPatch, reaffirmField } from "../applyStrategyPatch";
import { persistStrategyField, persistReaffirm } from "../persistStrategy";
import {
  readStrategy, readField, fieldValue, fieldStatus,
  isDecided, isStale, wasAgreed, staleFields, summarizeStrategy,
} from "../readStrategy";

/**
 * The same Supabase double campaignDiagnosis.test.js uses: metadata round-trips through
 * the row, so a write that clobbers a sibling key fails an assertion here instead of
 * losing an economics pin in production.
 */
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

function brokenSb(initialMeta = {}) {
  const api = {
    from() { return api; },
    select() { return api; },
    eq() { return api; },
    maybeSingle() { return Promise.resolve({ data: { metadata: initialMeta }, error: null }); },
    update() { return { eq: () => ({ eq: () => Promise.resolve({ error: { message: "down" } }) }) }; },
  };
  return api;
}

const ARGS = { userId: "u1", conversationId: "c1" };
const P = "prod-1";

/** Settle a field on a document, the way a beat's tool would. */
const settle = (doc, name, value, source = SOURCE.OWNER_AGREED) =>
  applyStrategyPatch(doc, { name, value, source, productId: P, nowIso: "2026-09-11T00:00:00Z" });

describe("product scoping", () => {
  it("refuses to hand one product's strategy to another", () => {
    // ⚠️ The failure this prevents: a pin written while pricing product A read as "the
    // budget is done" after the owner switched to product B.
    const doc = settle(null, "budget", { daily_cents: 45000 });
    const conversation = { metadata: { [CAMPAIGN_STRATEGY_KEY]: doc } };
    expect(readStrategy(conversation, { productId: P })).toBeTruthy();
    expect(readStrategy(conversation, { productId: "other" })).toBeNull();
    expect(readStrategy(conversation, {})).toBeNull();
  });

  it("starts a fresh document rather than writing onto another product's record", () => {
    const forA = settle(null, "budget", { daily_cents: 45000 });
    const forB = applyStrategyPatch(forA, {
      name: "budget", value: { daily_cents: 10000 }, productId: "prod-2", source: SOURCE.OWNER_STATED,
    });
    expect(forB.product_id).toBe("prod-2");
    expect(forB.fields.budget.value.daily_cents).toBe(10000);
    // The original is untouched — patches never mutate.
    expect(forA.fields.budget.value.daily_cents).toBe(45000);
  });
});

describe("the staleness cascade", () => {
  it("an offer knocks over the economics it was priced without", () => {
    // ⚠️ THE EDGE THAT MATTERS MOST. An offer costs margin and margin sets break-even.
    // Today the offer lands at the angles beat and nothing tells the owner the budget
    // they already agreed to was priced without it.
    let doc = settle(null, "economics", { projected_cpa_cents: 6000 });
    expect(fieldStatus(doc, "economics")).toBe(STATUS.SETTLED);

    doc = settle(doc, "offer", { type: "discount_percent", margin_impact_pct_points: 20 });
    expect(fieldStatus(doc, "economics")).toBe(STATUS.STALE);
    expect(doc.fields.economics.stale_because).toBe("offer");
    // The VALUE survives: stale means "look again", never "forget it".
    expect(fieldValue(doc, "economics").projected_cpa_cents).toBe(6000);
  });

  it("changing the objective invalidates everything priced for the old one", () => {
    // The live bug: the owner typed "leads", the pin still said SALES for eleven
    // minutes, and the ad set shipped optimizing for PURCHASE.
    let doc = settle(null, "objective", "SALES");
    doc = settle(doc, "economics", { projected_cpa_cents: 6000 });
    doc = settle(doc, "budget", { daily_cents: 45000 });
    doc = settle(doc, "objective", "LEADS");

    expect(staleFields(doc).sort()).toEqual(["budget", "economics"]);
  });

  it("re-stating the same decision changes nothing", () => {
    // ⚠️ Re-confirming an offer must not announce that break-even moved. An owner who
    // repeats themselves and gets told their economics changed concludes, correctly,
    // that the thing is not paying attention.
    const offer = { type: "free_shipping_threshold", margin_impact_pct_points: 6 };
    let doc = settle(null, "offer", offer);
    doc = settle(doc, "economics", { projected_cpa_cents: 6000 });
    // Same value, different key order — the writer's literal order must not matter.
    doc = settle(doc, "offer", { margin_impact_pct_points: 6, type: "free_shipping_threshold" });

    expect(fieldStatus(doc, "economics")).toBe(STATUS.SETTLED);
    expect(staleFields(doc)).toEqual([]);
  });

  it("a proposal never knocks over a decision", () => {
    // Blot thinking out loud must not invalidate what the owner settled.
    let doc = settle(null, "economics", { projected_cpa_cents: 6000 });
    doc = applyStrategyPatch(doc, {
      name: "offer", value: { type: "bundle" }, status: STATUS.PROPOSED,
      source: SOURCE.BLOT_PROPOSED, productId: P,
    });
    expect(fieldStatus(doc, "economics")).toBe(STATUS.SETTLED);
    expect(fieldStatus(doc, "offer")).toBe(STATUS.PROPOSED);
  });

  it("only settled fields go stale", () => {
    let doc = applyStrategyPatch(null, {
      name: "angles", value: ["a"], status: STATUS.PROPOSED, source: SOURCE.BLOT_PROPOSED, productId: P,
    });
    doc = settle(doc, "buyer_thesis", { believes: "agencies are the only option" });
    // angles was PROPOSED, not settled — it is already waiting on the owner.
    expect(fieldStatus(doc, "angles")).toBe(STATUS.PROPOSED);
    // And a field nobody ever touched stays absent rather than appearing as stale.
    expect(doc.fields.scenes).toBeUndefined();
  });
});

describe("what Blot may say the owner agreed to", () => {
  it("separates a value Blot derived from one a person actually moved", () => {
    // ⚠️ "We agreed to target problem-aware buyers" is a false sentence when nobody
    // agreed. diagnosisWasAgreed learned this; the document keeps the distinction.
    const derived = settle(null, "awareness", "solution_aware", SOURCE.BLOT_DERIVED);
    expect(isDecided(derived, "awareness")).toBe(true);
    expect(wasAgreed(derived, "awareness")).toBe(false);

    const agreed = settle(null, "awareness", "solution_aware", SOURCE.OWNER_AGREED);
    expect(wasAgreed(agreed, "awareness")).toBe(true);
  });

  it("a stale field is still decided, and still attributable", () => {
    let doc = settle(null, "economics", { projected_cpa_cents: 6000 }, SOURCE.OWNER_AGREED);
    doc = settle(doc, "offer", { type: "bundle" });
    expect(isStale(doc, "economics")).toBe(true);
    expect(isDecided(doc, "economics")).toBe(true);
    expect(wasAgreed(doc, "economics")).toBe(true);
  });
});

describe("reaffirming", () => {
  it("clears stale without pretending it was a fresh decision", () => {
    let doc = settle(null, "budget", { daily_cents: 45000 });
    doc = settle(doc, "objective", "LEADS");
    expect(isStale(doc, "budget")).toBe(true);

    doc = reaffirmField(doc, { name: "budget", source: SOURCE.OWNER_AGREED, ownerSaid: "same number is fine", nowIso: "2026-09-11T01:00:00Z" });
    expect(fieldStatus(doc, "budget")).toBe(STATUS.SETTLED);
    expect(doc.fields.budget.stale_because).toBeNull();
    expect(doc.fields.budget.reaffirmed_at).toBe("2026-09-11T01:00:00Z");
    expect(fieldValue(doc, "budget").daily_cents).toBe(45000);
  });
});

describe("persistence", () => {
  it("round-trips the writer's real output into the reader", async () => {
    // ⚠️ NO HAND-WRITTEN FIXTURE ON THE READER SIDE. The awareness bug survived months
    // because every test fed the reader a shape no writer produced.
    const { api, state } = sb();
    const conversation = { metadata: {} };
    const res = await persistStrategyField({
      supabase: api, ...ARGS, conversation, productId: P,
      name: "offer", value: null, source: SOURCE.OWNER_STATED, ownerSaid: "no discount, full price",
    });
    expect(res.persisted).toBe(true);

    const roundTripped = readStrategy({ metadata: state.metadata }, { productId: P });
    // null is a REAL settled value here — "full price" is a decision, not an absence.
    expect(fieldValue(roundTripped, "offer")).toBeNull();
    expect(fieldStatus(roundTripped, "offer")).toBe(STATUS.SETTLED);
    expect(wasAgreed(roundTripped, "offer")).toBe(true);
    expect(readField(roundTripped, "offer").owner_said).toBe("no discount, full price");
  });

  it("never clobbers a sibling metadata key", async () => {
    const { api, state } = sb({ economics_pin: { product_id: P }, active_plan_id: "plan-9" });
    await persistStrategyField({
      supabase: api, ...ARGS, conversation: {}, productId: P,
      name: "budget", value: { daily_cents: 45000 }, source: SOURCE.OWNER_STATED,
    });
    expect(state.metadata.economics_pin).toEqual({ product_id: P });
    expect(state.metadata.active_plan_id).toBe("plan-9");
    expect(state.metadata[CAMPAIGN_STRATEGY_KEY]).toBeTruthy();
  });

  it("reports what it knocked over, so the caller can say so in the same breath", async () => {
    const { api, state } = sb();
    const conversation = { metadata: {} };
    await persistStrategyField({
      supabase: api, ...ARGS, conversation, productId: P,
      name: "economics", value: { projected_cpa_cents: 6000 }, source: SOURCE.BLOT_DERIVED,
    });
    const res = await persistStrategyField({
      supabase: api, ...ARGS, conversation, productId: P,
      name: "offer", value: { type: "discount_percent" }, source: SOURCE.OWNER_STATED,
    });
    expect(res.stale).toEqual(["economics"]);
    expect(state.metadata[CAMPAIGN_STRATEGY_KEY].fields.economics.status).toBe(STATUS.STALE);
  });

  it("mirrors in memory so the rest of the turn sees the write", async () => {
    const { api } = sb();
    const conversation = { metadata: {} };
    await persistStrategyField({
      supabase: api, ...ARGS, conversation, productId: P,
      name: "awareness", value: "product_aware", source: SOURCE.OWNER_CORRECTED,
    });
    expect(fieldValue(readStrategy(conversation, { productId: P }), "awareness")).toBe("product_aware");
  });

  it("a failed write is never agreement", async () => {
    // ⚠️ A beat that ends on a save that did not happen asks the owner to approve the
    // thing they just approved.
    const res = await persistStrategyField({
      supabase: brokenSb(), ...ARGS, conversation: {}, productId: P,
      name: "budget", value: { daily_cents: 45000 }, source: SOURCE.OWNER_STATED,
    });
    expect(res.persisted).toBe(false);
    expect(res.skipped).toBe("write_failed");
  });

  it("refuses to write without a product in scope", async () => {
    const res = await persistStrategyField({
      supabase: sb().api, ...ARGS, conversation: {}, productId: null,
      name: "budget", value: { daily_cents: 45000 }, source: SOURCE.OWNER_STATED,
    });
    expect(res.persisted).toBe(false);
    expect(res.skipped).toBe("no_product");
  });

  it("reaffirm does nothing to another product's document", async () => {
    const { api } = sb({ [CAMPAIGN_STRATEGY_KEY]: settle(null, "budget", { daily_cents: 45000 }) });
    const res = await persistReaffirm({
      supabase: api, ...ARGS, conversation: {}, productId: "prod-2", name: "budget",
    });
    expect(res.persisted).toBe(false);
    expect(res.skipped).toBe("no_change");
  });
});

describe("summarizeStrategy", () => {
  it("reports data, not prose, so two renderers cannot disagree", () => {
    let doc = settle(null, "objective", "LEADS", SOURCE.OWNER_STATED);
    doc = settle(doc, "economics", { projected_cpa_cents: 6000 }, SOURCE.BLOT_DERIVED);
    doc = settle(doc, "offer", { type: "lead_magnet" }, SOURCE.OWNER_AGREED);

    const rows = summarizeStrategy(doc);
    const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
    expect(byName.objective.agreed).toBe(true);
    expect(byName.economics.agreed).toBe(false);
    expect(byName.economics.status).toBe(STATUS.STALE);
    expect(rows.every((r) => typeof r.status === "string")).toBe(true);
  });
});
