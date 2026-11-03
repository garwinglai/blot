import { describe, it, expect } from "vitest";
import { resolveRevenuePerOrder, customerValueFor } from "../resolveRevenuePerOrder";

// Owner call 2026-11-03: what a customer is worth lives on the product.
describe("what a customer is worth, from the product", () => {
  const sub = { product_type: "subscription", price_cents: 5900, customer_value_cents: 35400 };

  it("comes first for a subscription and a service", () => {
    expect(resolveRevenuePerOrder({ product: sub })).toEqual({ cents: 35400, source: "customer_value" });
    expect(resolveRevenuePerOrder({ product: { product_type: "service", price_cents: 180000, customer_value_cents: 540000 } })).toEqual({ cents: 540000, source: "customer_value" });
  });

  it("is ignored on a physical or digital product", () => {
    expect(resolveRevenuePerOrder({ product: { product_type: "physical_product", price_cents: 4000, customer_value_cents: 90000 } }).source).toBe("product_price");
  });

  it("falls back to the price, never an account-wide lifetime value", () => {
    // Owner call 2026-11-03: "if there's no value, that means there's no value."
    expect(resolveRevenuePerOrder({ product: { ...sub, customer_value_cents: null }, statedLtvCents: 11800 }).source).toBe("product_price");
  });

  it("is one rule for every caller", () => {
    expect(customerValueFor(sub)).toBe(35400);
    expect(customerValueFor({ ...sub, customer_value_cents: null })).toBeNull();
    expect(customerValueFor({ product_type: "physical_product", customer_value_cents: 9000 })).toBeNull();
  });
});
