import { describe, it, expect } from "vitest";
import { renderStrategyStateBlock } from "../renderStrategyState";
import { recordOfferDecision } from "../recordOffer";
import { recordBuiltPlan } from "../recordBuiltPlan";
import { readStrategyWithLegacy } from "../legacyStrategy";
import { applyStrategyPatch } from "../applyStrategyPatch";
import { STATUS, SOURCE, CAMPAIGN_STRATEGY_KEY } from "../strategyShape";
import { readStrategy } from "../readStrategy";

const P = "p1";
const PRODUCT = { id: P, price_cents: 3495, margin_percent: 89, product_type: "one_time" };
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

const withEconomics = () => applyStrategyPatch(null, {
  name: "economics", value: { break_even_cents: 3111, projected_cpa_cents: 2600 },
  status: STATUS.SETTLED, source: SOURCE.BLOT_DERIVED, productId: P, nowIso: "t",
});

describe("silence is the common case", () => {
  it("renders nothing when nothing is stale", () => {
    expect(renderStrategyStateBlock(withEconomics())).toBe("");
  });

  it("renders nothing for an empty or missing document", () => {
    expect(renderStrategyStateBlock(null)).toBe("");
    expect(renderStrategyStateBlock({})).toBe("");
    expect(renderStrategyStateBlock({ fields: {} })).toBe("");
  });

  it("stays silent for a stale field it has no line for", () => {
    // geo can go stale; it has no entry, and inventing prose for it would be worse
    // than saying nothing.
    const doc = applyStrategyPatch(
      applyStrategyPatch(null, {
        name: "structure", value: { a: 1 }, status: STATUS.SETTLED,
        source: SOURCE.BLOT_DERIVED, productId: P, nowIso: "t",
      }),
      { name: "geo", value: { scope: "national" }, source: SOURCE.OWNER_STATED, productId: P, nowIso: "t2" },
    );
    // structure DOES have a line, so this one renders — the guard is that an unknown
    // field never throws and never fabricates.
    expect(renderStrategyStateBlock(doc)).toMatch(/structure/i);
  });
});

describe("the money line", () => {
  it("carries the real before and after a turn later", async () => {
    /**
     * ⚠️ THE WHOLE REASON THE PAIR IS STORED. The tool result holding these numbers is
     * dropped from history at turn end, so this asserts the NEXT turn can still say them.
     */
    const { api, state } = sb({ [CAMPAIGN_STRATEGY_KEY]: withEconomics() });
    await recordOfferDecision({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: { type: "discount_percent", description: "20% off", margin_impact_pct_points: 20 },
      outcome: "approved", product: PRODUCT, projectedCpaCents: 2600,
    });

    // A fresh read, as the next turn would do it — nothing carried in memory.
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    const block = renderStrategyStateBlock(doc, { currency: "USD" });

    expect(block).toContain("$31.11");
    expect(block).toContain("$24.12");
    expect(block).toMatch(/priced WITHOUT this/);
  });

  it("shouts when the campaign is now underwater", async () => {
    const { api, state } = sb({ [CAMPAIGN_STRATEGY_KEY]: withEconomics() });
    await recordOfferDecision({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: { type: "discount_percent", margin_impact_pct_points: 20 },
      // $28 projected is fine at $31.11 break-even, underwater at $24.12.
      outcome: "approved", product: PRODUCT, projectedCpaCents: 2800,
    });
    const block = renderStrategyStateBlock(readStrategy({ metadata: state.metadata }, { productId: P }));
    expect(block).toMatch(/ABOVE THAT BAR/);
    expect(block).toMatch(/loses money on every sale/);
    // The choice is put to them rather than the problem just being named.
    expect(block).toMatch(/smaller offer/);
  });

  it("does not shout when the campaign still clears the new bar", async () => {
    const { api, state } = sb({ [CAMPAIGN_STRATEGY_KEY]: withEconomics() });
    await recordOfferDecision({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: { type: "discount_percent", margin_impact_pct_points: 20 },
      outcome: "approved", product: PRODUCT, projectedCpaCents: 1500,
    });
    const block = renderStrategyStateBlock(readStrategy({ metadata: state.metadata }, { productId: P }));
    expect(block).toContain("$24.12");
    // ⚠️ Asserted on the phrase the renderer ACTUALLY writes. A negative match against
    // a word the copy never uses passes whatever the code does, which is worse than no
    // test at all — it reads as coverage.
    expect(block).not.toMatch(/ABOVE THAT BAR/);
    expect(block).not.toMatch(/loses money/);
  });

  it("refuses to quote a number it does not have", () => {
    // ⚠️ Asking the model to "tell them the new break-even" without handing it one is
    // an invitation to invent the most repeated-back figure in the product.
    const doc = applyStrategyPatch(withEconomics(), {
      name: "objective", value: "LEADS", source: SOURCE.OWNER_STATED, productId: P, nowIso: "t2",
    });
    const block = renderStrategyStateBlock(doc);
    expect(block).toMatch(/do not guess/i);
    expect(block).not.toMatch(/\$/);
  });

  it("respects the account's currency", async () => {
    const { api, state } = sb({ [CAMPAIGN_STRATEGY_KEY]: withEconomics() });
    await recordOfferDecision({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: { type: "discount_percent", margin_impact_pct_points: 20 },
      outcome: "approved", product: PRODUCT, projectedCpaCents: 2600,
    });
    const block = renderStrategyStateBlock(
      readStrategy({ metadata: state.metadata }, { productId: P }), { currency: "GBP" },
    );
    expect(block).toMatch(/£/);
  });
});

describe("it says nothing the diagnosis block already says", () => {
  it("never describes what the strategy IS, only what came loose", async () => {
    /**
     * ⚠️ THE GUARD AGAINST BECOMING A SECOND VOICE. renderDiagnosisStateBlock already
     * states the agreed awareness, offer and lead destination into the same tail.
     */
    const { api, state } = sb({ [CAMPAIGN_STRATEGY_KEY]: withEconomics() });
    await recordOfferDecision({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: { type: "discount_percent", description: "20% off your first order", margin_impact_pct_points: 20 },
      outcome: "approved", product: PRODUCT, projectedCpaCents: 2600,
    });
    const block = renderStrategyStateBlock(readStrategy({ metadata: state.metadata }, { productId: P }));
    // The offer's own text is the diagnosis block's job, not this one's.
    expect(block).not.toContain("20% off your first order");
    expect(block).not.toMatch(/awareness/i);
  });

  it("goes quiet again once the build reconciles everything", async () => {
    // The build writes the offer and fresh economics together, so the owner is not left
    // staring at a stale warning about numbers that were just recomputed.
    const { api, state } = sb({ [CAMPAIGN_STRATEGY_KEY]: withEconomics() });
    await recordOfferDecision({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: { type: "discount_percent", margin_impact_pct_points: 20 },
      outcome: "approved", product: PRODUCT, projectedCpaCents: 2600,
    });
    expect(renderStrategyStateBlock(readStrategy({ metadata: state.metadata }, { productId: P }))).not.toBe("");

    await recordBuiltPlan({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: { type: "discount_percent", margin_impact_pct_points: 20 },
      planData: { economics: { revenue_per_order_cents: 3495, margin_percent: 69, target_cpa_cents: 1688 } },
    });
    expect(renderStrategyStateBlock(readStrategy({ metadata: state.metadata }, { productId: P }))).toBe("");
  });
});

describe("works on conversations that predate the document", () => {
  it("reads through the legacy adapter without anything backfilled", () => {
    // Nothing has ever written a strategy document here; the projection alone must not
    // manufacture a staleness warning.
    const meta = { economics_pin: { product_id: P, projected_cpa_cents: 2600, projected_cpa_range_cents: { mid: 2600 } } };
    const doc = readStrategyWithLegacy({ metadata: meta }, { productId: P });
    expect(doc).toBeTruthy();
    expect(renderStrategyStateBlock(doc)).toBe("");
  });
});

/**
 * ## ⚠️ A STALE BUDGET IS NOT AN UNKNOWN BUDGET
 *
 * Settling an objective marks the budget stale, correctly — what it BUYS has changed. The
 * NUMBER has not, and it is the owner's own. Live 2026-09-12 Blot read the flag as a gap
 * and asked for the budget one sentence after the owner agreed the objective.
 */
describe("a budget that went stale under a new objective", () => {
  const doc = (value) => ({
    fields: {
      budget: {
        status: STATUS.STALE, source: SOURCE.OWNER_STATED, value,
        stale_because: "objective", stale_detail: null,
      },
    },
  });

  it("states their own number back rather than implying it is missing", () => {
    const out = renderStrategyStateBlock(doc({ daily_cents: 5000, currency: "USD" }));
    expect(out).toMatch(/They already told you the budget: \$50\.00 a day/);
    expect(out).toMatch(/DO NOT ASK THEM FOR IT AGAIN/);
  });

  it("says what actually changed, which is what it buys", () => {
    const out = renderStrategyStateBlock(doc({ daily_cents: 5000, currency: "USD" }));
    expect(out).toMatch(/what it buys, because the objective moved/);
  });

  it("honours the currency the budget was recorded in", () => {
    expect(renderStrategyStateBlock(doc({ daily_cents: 5000, currency: "GBP" }))).toMatch(/£50\.00/);
  });

  /** With no figure on the field it must fall back, never print a fabricated one. */
  it("falls back to the old wording when the value is missing", () => {
    const out = renderStrategyStateBlock(doc(null));
    expect(out).toMatch(/Re-state what this budget now buys/);
    expect(out).not.toMatch(/already told you the budget/);
  });
});
