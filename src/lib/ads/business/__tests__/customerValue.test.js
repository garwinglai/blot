import { describe, it, expect } from "vitest";
import { resolveRevenuePerOrder, customerValueFor } from "../resolveRevenuePerOrder";

// Owner call 2026-11-03: what a customer is worth lives on the product.
describe("what a customer is worth, from the product", () => {
  const sub = { product_type: "subscription", price_cents: 5900, customer_value_cents: 35400 };

  it("comes first for a subscription and a service", () => {
    expect(resolveRevenuePerOrder({ product: sub, statedLtvCents: 11800 })).toEqual({ cents: 35400, source: "customer_value" });
    expect(resolveRevenuePerOrder({ product: { product_type: "service", price_cents: 180000, customer_value_cents: 540000 } })).toEqual({ cents: 540000, source: "customer_value" });
  });

  it("is ignored on a physical or digital product", () => {
    expect(resolveRevenuePerOrder({ product: { product_type: "physical_product", price_cents: 4000, customer_value_cents: 90000 } }).source).toBe("product_price");
  });

  it("falls back to the account lifetime value, then the price", () => {
    expect(resolveRevenuePerOrder({ product: { ...sub, customer_value_cents: null }, statedLtvCents: 11800 }).source).toBe("stated_ltv");
    expect(resolveRevenuePerOrder({ product: { ...sub, customer_value_cents: null } }).source).toBe("product_price");
  });

  it("is one rule for every caller", () => {
    expect(customerValueFor(sub, 11800)).toBe(35400);
    expect(customerValueFor({ ...sub, customer_value_cents: null }, 11800)).toBe(11800);
    expect(customerValueFor({ product_type: "service", price_cents: 100 }, 11800)).toBeNull();
  });
});
