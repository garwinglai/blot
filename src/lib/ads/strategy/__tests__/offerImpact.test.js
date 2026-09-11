import { describe, it, expect } from "vitest";
import { computeOfferImpact, goesUnderwater } from "../offerImpact";
import { recordOfferDecision, offerStanding } from "../recordOffer";
import { normalizeOffer, STATUS, SOURCE, CAMPAIGN_STRATEGY_KEY } from "../strategyShape";
import { readStrategy, fieldValue, fieldStatus, wasAgreed } from "../readStrategy";
import { applyStrategyPatch } from "../applyStrategyPatch";

/** Ellie Pad's real shape from the break-even work: $34.95 at 89% margin. */
const PRODUCT = { id: "p1", price_cents: 3495, margin_percent: 89, product_type: "one_time" };
const P = "p1";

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

const ARGS = { userId: "u1", conversationId: "c1" };

describe("computeOfferImpact", () => {
  it("prices break-even off unit price, never the basket AOV", () => {
    // ⚠️ The inflation this guards: basket AOV × the single product's margin made
    // break-even $88.11 and hid that an $80 cold CPA loses money.
    const impact = computeOfferImpact({
      product: { ...PRODUCT, aov_cents: 9900 },
      offer: null,
    });
    expect(impact.before.break_even_cents).toBe(3111); // 3495 × 0.89
    expect(impact.revenue_source).toBe("product_price");
  });

  it("a discount moves break-even down by the margin it removes", () => {
    const impact = computeOfferImpact({
      product: PRODUCT,
      offer: normalizeOffer({ type: "discount_percent", description: "20% off", margin_impact_pct_points: 20 }),
    });
    expect(impact.applied).toBe(true);
    expect(impact.before.break_even_cents).toBe(3111);
    // 89% - 20 points = 69% → 3495 × 0.69
    expect(impact.after.break_even_cents).toBe(2412);
    expect(impact.break_even_delta_cents).toBe(-699);
  });

  it("an offer with no economic impact moves nothing and says so", () => {
    // A lead magnet on a non-purchase step legitimately costs no margin.
    const impact = computeOfferImpact({
      product: PRODUCT,
      offer: normalizeOffer({ type: "lead_magnet", description: "free teardown" }),
    });
    expect(impact.applied).toBe(false);
    expect(impact.after.break_even_cents).toBe(impact.before.break_even_cents);
  });

  it("names the missing field instead of guessing a break-even", () => {
    // ⚠️ A confident number resting on nothing would flow into the owner's decision
    // about whether a discount is affordable.
    expect(computeOfferImpact({ product: { margin_percent: 89 }, offer: null }).unknowable).toBe("no_price");
    expect(computeOfferImpact({ product: { price_cents: 3495 }, offer: null }).unknowable).toBe("no_margin");
    expect(computeOfferImpact({ product: null, offer: null }).before.break_even_cents).toBeNull();
  });

  it("a bundle that lifts basket size raises break-even", () => {
    const impact = computeOfferImpact({
      product: PRODUCT,
      offer: normalizeOffer({ type: "bundle", description: "2-pack", aov_impact_pct: 40 }),
    });
    expect(impact.after.revenue_cents).toBeGreaterThan(impact.before.revenue_cents);
    expect(impact.break_even_delta_cents).toBeGreaterThan(0);
  });
});

describe("goesUnderwater", () => {
  it("catches the flip from profitable to not", () => {
    const impact = computeOfferImpact({
      product: PRODUCT,
      offer: normalizeOffer({ type: "discount_percent", margin_impact_pct_points: 20 }),
    });
    // $28 projected: fine at full price ($31.11), underwater after ($24.12).
    const water = goesUnderwater(impact, 2800);
    expect(water.now_underwater).toBe(true);
    expect(water.flipped).toBe(true);
  });

  it("does not cry wolf when it was already underwater", () => {
    const impact = computeOfferImpact({
      product: PRODUCT,
      offer: normalizeOffer({ type: "discount_percent", margin_impact_pct_points: 20 }),
    });
    const water = goesUnderwater(impact, 9000);
    expect(water.now_underwater).toBe(true);
    expect(water.flipped).toBe(false);
  });

  it("returns null rather than a cheerful false when a side is unknown", () => {
    expect(goesUnderwater(null, 2800)).toBeNull();
    expect(goesUnderwater(computeOfferImpact({ product: PRODUCT, offer: null }), null)).toBeNull();
  });
});

describe("offerStanding", () => {
  it("only a person's answer is attributable", () => {
    expect(offerStanding("approved")).toEqual([STATUS.SETTLED, SOURCE.OWNER_AGREED]);
    expect(offerStanding("corrected")).toEqual([STATUS.SETTLED, SOURCE.OWNER_CORRECTED]);
    expect(offerStanding("owner_stated")).toEqual([STATUS.SETTLED, SOURCE.OWNER_STATED]);
    // ⚠️ Waved off must not settle, or a skipped read would knock the owner's own
    // economics stale on their way past it.
    expect(offerStanding("skipped")).toEqual([STATUS.PROPOSED, SOURCE.BLOT_PROPOSED]);
  });
});

describe("recordOfferDecision", () => {
  /** A document that already has agreed economics, the way the budget beat leaves it. */
  const withEconomics = () => applyStrategyPatch(null, {
    name: "economics", value: { projected_cpa_cents: 2800 },
    status: STATUS.SETTLED, source: SOURCE.BLOT_DERIVED, productId: P, nowIso: "t",
  });

  it("records the offer, marks the economics stale, and hands back the sentence", async () => {
    const { api, state } = sb({ [CAMPAIGN_STRATEGY_KEY]: withEconomics() });
    const conversation = { metadata: state.metadata };

    const res = await recordOfferDecision({
      supabase: api, ...ARGS, conversation, productId: P,
      offer: { type: "discount_percent", description: "20% off first order", margin_impact_pct_points: 20 },
      outcome: "approved",
      ownerSaid: "yeah do 20 percent",
      product: PRODUCT,
      projectedCpaCents: 2800,
    });

    expect(res.recorded).toBe(true);
    expect(res.stale).toEqual(["economics"]);
    expect(res.impact.before.break_even_cents).toBe(3111);
    expect(res.impact.after.break_even_cents).toBe(2412);
    expect(res.underwater.flipped).toBe(true);
    expect(res.say).toMatch(/UNDERWATER/);

    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldValue(doc, "offer").description).toBe("20% off first order");
    expect(wasAgreed(doc, "offer")).toBe(true);
    expect(fieldStatus(doc, "economics")).toBe(STATUS.STALE);
  });

  it("full price is a decision, recorded, with a short line back", async () => {
    const { api, state } = sb();
    const res = await recordOfferDecision({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata },
      productId: P, offer: null, outcome: "approved", product: PRODUCT,
    });
    expect(res.recorded).toBe(true);
    expect(res.offer).toBeNull();
    expect(res.say).toMatch(/full price/i);
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldStatus(doc, "offer")).toBe(STATUS.SETTLED);
    expect(fieldValue(doc, "offer")).toBeNull();
  });

  it("says nothing when an offer moves no number", async () => {
    // ⚠️ Manufacturing "no change to your economics!" spends the owner's attention on
    // a non-event.
    const { api, state } = sb({ [CAMPAIGN_STRATEGY_KEY]: withEconomics() });
    const res = await recordOfferDecision({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata },
      productId: P, offer: { type: "lead_magnet", description: "free audit" },
      outcome: "approved", product: PRODUCT, projectedCpaCents: 2800,
    });
    expect(res.say).toBeNull();
    expect(res.stale).toEqual([]);
    expect(fieldStatus(readStrategy({ metadata: state.metadata }, { productId: P }), "economics")).toBe(STATUS.SETTLED);
  });

  it("a skipped answer proposes, and leaves settled economics alone", async () => {
    const { api, state } = sb({ [CAMPAIGN_STRATEGY_KEY]: withEconomics() });
    const res = await recordOfferDecision({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata },
      productId: P, offer: { type: "discount_percent", margin_impact_pct_points: 20 },
      outcome: "skipped", product: PRODUCT, projectedCpaCents: 2800,
    });
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldStatus(doc, "offer")).toBe(STATUS.PROPOSED);
    expect(fieldStatus(doc, "economics")).toBe(STATUS.SETTLED);
    expect(res.stale).toEqual([]);
  });

  it("asks for the missing number instead of promising what the offer costs", async () => {
    const { api, state } = sb();
    const res = await recordOfferDecision({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata },
      productId: P, offer: { type: "discount_percent", margin_impact_pct_points: 20 },
      outcome: "approved", product: { id: P, price_cents: 3495 },
    });
    expect(res.impact.unknowable).toBe("no_margin");
    expect(res.say).toMatch(/margin/i);
  });

  it("a failed write is never a recorded decision", async () => {
    const broken = {
      from() { return broken; },
      select() { return broken; },
      eq() { return broken; },
      maybeSingle() { return Promise.resolve({ data: { metadata: {} }, error: null }); },
      update() { return { eq: () => ({ eq: () => Promise.resolve({ error: { message: "down" } }) }) }; },
    };
    const res = await recordOfferDecision({
      supabase: broken, ...ARGS, conversation: {}, productId: P,
      offer: null, outcome: "approved", product: PRODUCT,
    });
    expect(res.recorded).toBe(false);
    expect(res.say).toBeNull();
  });
});
