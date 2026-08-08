import { describe, it, expect } from "vitest";
import { resolveRevenuePerOrder, describeRevenueSource } from "../resolveRevenuePerOrder";

const subscription = { product_type: "subscription", price_cents: 5900, margin_pct: 90 };
const physical = { product_type: "physical_product", price_cents: 5900 };

describe("resolveRevenuePerOrder — subscription lifetime value", () => {
  it("uses stated LTV for a subscription instead of one billing period", () => {
    const r = resolveRevenuePerOrder({ product: subscription, statedLtvCents: 47200 });
    expect(r).toEqual({ cents: 47200, source: "stated_ltv" });
  });

  it("falls back to unit price when no LTV is stated, rather than guessing a retention curve", () => {
    const r = resolveRevenuePerOrder({ product: subscription, statedLtvCents: null });
    expect(r).toEqual({ cents: 5900, source: "product_price" });
  });

  it("never applies LTV to a non-subscription product", () => {
    // A stray ltv_cents on the account must not inflate a one-off product's
    // break-even. The gate is product_type, not the presence of the value.
    const r = resolveRevenuePerOrder({ product: physical, statedLtvCents: 47200 });
    expect(r).toEqual({ cents: 5900, source: "product_price" });
  });

  it("keeps a measured past-campaign override above stated LTV", () => {
    const r = resolveRevenuePerOrder({
      product: subscription,
      statedLtvCents: 47200,
      override: { cents: 61000, campaign_name: "Spring" },
    });
    expect(r.source).toBe("past_campaign_aov");
    expect(r.cents).toBe(61000);
  });

  it("ignores a zero or negative LTV", () => {
    expect(resolveRevenuePerOrder({ product: subscription, statedLtvCents: 0 }).source).toBe("product_price");
    expect(resolveRevenuePerOrder({ product: subscription, statedLtvCents: -100 }).source).toBe("product_price");
  });

  it("describes the LTV source in plain language", () => {
    expect(describeRevenueSource("stated_ltv")).toBe("the lifetime value you set");
  });
});

describe("resolveRevenuePerOrder — existing cascade is unchanged", () => {
  it("still defaults a physical product to unit price, not basket AOV", () => {
    const r = resolveRevenuePerOrder({ product: { ...physical, aov_cents: 8811 } });
    expect(r).toEqual({ cents: 5900, source: "product_price" });
  });

  it("still returns null when there is nothing to go on", () => {
    expect(resolveRevenuePerOrder({ product: null })).toBeNull();
    expect(resolveRevenuePerOrder()).toBeNull();
  });
});
