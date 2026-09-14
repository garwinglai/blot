import { describe, it, expect } from "vitest";
import { computeOfferImpact } from "../offerImpact";

/** Ellie Pad's real shape from the break-even work: $34.95 at 89% margin. */
const PRODUCT = { id: "p1", price_cents: 3495, margin_percent: 89, product_type: "one_time" };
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
      offer: { type: "discount_percent", description: "20% off", margin_impact_pct_points: 20, aov_impact_pct: null },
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
      offer: { type: "lead_magnet", description: "free teardown", margin_impact_pct_points: null, aov_impact_pct: null },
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
      offer: { type: "bundle", description: "2-pack", margin_impact_pct_points: null, aov_impact_pct: 40 },
    });
    expect(impact.after.revenue_cents).toBeGreaterThan(impact.before.revenue_cents);
    expect(impact.break_even_delta_cents).toBeGreaterThan(0);
  });
});
