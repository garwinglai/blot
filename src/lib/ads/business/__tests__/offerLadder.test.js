import { describe, it, expect } from "vitest";
import {
  buildOfferOptions, marginCost, costIsConfirmed, offerCanBeTheVariable,
} from "../offerLadder";

/** $59 at 70% margin: break-even is $41.30 at full price. */
const PRODUCT = { price_cents: 5900, margin_percent: 70, product_type: "physical" };

const offer = (description, pts) => ({
  type: "discount", description, margin_impact_pct_points: pts,
  aov_impact_pct: null, new_customers_only: null, applies_to_ad_index: null,
});

describe("what an offer costs", () => {
  it("reads the margin points it gives away", () => {
    expect(marginCost(offer("20% off", 20))).toBe(20);
    expect(marginCost(null)).toBe(0);
  });

  /**
   * ⚠️ NULL IS NOT ZERO. An offer whose cost nobody stated is UNKNOWN, and pricing unknown
   * as free is exactly how an unconfirmed model estimate became a break-even.
   */
  it("reports an unstated cost as unknown, never as free", () => {
    expect(marginCost(offer("something vague", null))).toBeNull();
    expect(marginCost("a phrase from chat")).toBeNull();
  });

  it("counts full price as confirmed without asking anyone", () => {
    expect(costIsConfirmed(null)).toBe(true);
  });

  it("counts a cost the owner stated as confirmed and anything else as not", () => {
    const o = offer("20% off first order", 20);
    expect(costIsConfirmed(o, { confirmedDescriptions: ["20% off first order"] })).toBe(true);
    expect(costIsConfirmed(o, { confirmedDescriptions: ["free shipping"] })).toBe(false);
    expect(costIsConfirmed(o, {})).toBe(false);
  });
});

/**
 * ## ⚠️ FULL PRICE IS OPTION ZERO, ALWAYS
 *
 * It costs nothing, it is what most of these businesses should pick, and a list without
 * it quietly reframes the question as "which discount".
 */
describe("pricing the options", () => {
  const build = (over = {}) => buildOfferOptions({
    product: PRODUCT, projectedCpaCents: 3500, currency: "USD", ...over,
  });

  it("always leads with full price", () => {
    const { options } = build({ candidates: [offer("20% off", 20)] });
    expect(options[0].is_full_price).toBe(true);
    expect(options[0].break_even_display).toBe("$41.30");
    expect(options[0].needs_confirmation).toBe(false);
  });

  it("shows what each option leaves to pay for a sale", () => {
    const { options } = build({
      candidates: [offer("20% off", 20)],
      confirmedDescriptions: ["20% off"],
    });
    // Full price: $41.30 break-even against a $35 projected cost leaves $6.30.
    expect(options[0].headroom_display).toBe("$6.30");
    expect(options[0].underwater).toBe(false);
    // 20 points of margin gone: break-even falls under the projected cost.
    expect(options[1].underwater).toBe(true);
  });

  it("marks an option whose cost nobody confirmed", () => {
    const out = build({ candidates: [offer("20% off", 20)] });
    expect(out.options[1].needs_confirmation).toBe(true);
    expect(out.any_unconfirmed).toBe(true);
  });

  it("reads as a ladder without anyone writing one — cheapest first", () => {
    const { options } = build({
      candidates: [offer("30% off", 30), offer("free shipping", 8), offer("10% off", 10)],
    });
    expect(options.slice(1).map((o) => o.margin_points_given_up)).toEqual([8, 10, 30]);
  });

  /** An offer nobody has costed cannot be compared to one that is costed, so it sorts last. */
  it("sorts an uncosted offer below every costed one", () => {
    const { options } = build({
      candidates: [offer("mystery bundle", null), offer("30% off", 30)],
    });
    expect(options[1].margin_points_given_up).toBe(30);
    expect(options[2].margin_points_given_up).toBeNull();
  });

  it("drops duplicates rather than pricing the same offer twice", () => {
    const { options } = build({ candidates: [offer("20% off", 20), offer("20% OFF", 20)] });
    expect(options).toHaveLength(2);
  });

  it("says what is missing rather than inventing a break-even", () => {
    const { options } = buildOfferOptions({
      product: { price_cents: 5900, margin_percent: null },
      candidates: [offer("20% off", 20)],
    });
    expect(options[0].unknowable).toBe("no_margin");
    expect(options[0].break_even_display).toBeNull();
  });

  it("does not throw when handed nothing", () => {
    expect(() => buildOfferOptions({})).not.toThrow();
    expect(buildOfferOptions({}).options).toHaveLength(1);
  });
});

/**
 * ## ⚠️ ONE VARIABLE AT A TIME
 *
 * A campaign whose ad sets differ by angle is measuring angles. Make the offer differ too
 * and every result has two explanations and settles neither.
 */
describe("whether the offer may be the tested variable", () => {
  it("refuses while the angles are what varies, and says why", () => {
    const v = offerCanBeTheVariable({ anglesAreVarying: true });
    expect(v.allowed).toBe(false);
    expect(v.why).toMatch(/two explanations/);
  });

  it("refuses when the budget cannot carry both arms out of learning", () => {
    const v = offerCanBeTheVariable({
      anglesAreVarying: false, adSetCount: 2, weeklyConversions: 40,
    });
    expect(v.allowed).toBe(false);
    expect(v.why).toMatch(/about 20 conversions a week/);
    expect(v.why).toMatch(/roughly 50/);
  });

  it("allows it when the angles are constant and the volume is there", () => {
    const v = offerCanBeTheVariable({
      anglesAreVarying: false, adSetCount: 2, weeklyConversions: 140,
    });
    expect(v.allowed).toBe(true);
  });
});
