import { describe, it, expect } from "vitest";
import { resolveRevenuePerOrder, describeRevenueSource } from "../resolveRevenuePerOrder";

const subscription = { product_type: "subscription", price_cents: 5900, margin_pct: 90 };
const physical = { product_type: "physical_product", price_cents: 5900 };

describe("resolveRevenuePerOrder — subscription lifetime value", () => {
  it("uses the lifetime value saved on the product instead of one billing period", () => {
    const r = resolveRevenuePerOrder({ product: { ...subscription, customer_value_cents: 47200 } });
    expect(r).toEqual({ cents: 47200, source: "customer_value" });
  });

  it("falls back to unit price when none is saved, rather than guessing a retention curve", () => {
    expect(resolveRevenuePerOrder({ product: subscription })).toEqual({ cents: 5900, source: "product_price" });
  });

  it("never reads an account-wide lifetime value (owner call 2026-11-03)", () => {
    expect(resolveRevenuePerOrder({ product: subscription, statedLtvCents: 47200 })).toEqual({ cents: 5900, source: "product_price" });
  });

  it("never applies a value to a non-subscription product", () => {
    const r = resolveRevenuePerOrder({ product: { ...physical, customer_value_cents: 47200 } });
    expect(r).toEqual({ cents: 5900, source: "product_price" });
  });

  it("keeps a measured past-campaign override above the saved value", () => {
    const r = resolveRevenuePerOrder({
      product: { ...subscription, customer_value_cents: 47200 },
      override: { cents: 61000, campaign_name: "Spring" },
    });
    expect(r.source).toBe("past_campaign_aov");
    expect(r.cents).toBe(61000);
  });

  it("ignores a zero or negative value", () => {
    expect(resolveRevenuePerOrder({ product: { ...subscription, customer_value_cents: 0 } }).source).toBe("product_price");
    expect(resolveRevenuePerOrder({ product: { ...subscription, customer_value_cents: -100 } }).source).toBe("product_price");
  });

  it("describes the source in plain language", () => {
    expect(describeRevenueSource("customer_value")).toBe("the value per customer saved on the product");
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
