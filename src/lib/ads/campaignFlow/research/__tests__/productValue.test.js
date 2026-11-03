import { describe, it, expect } from "vitest";
import { buildProductSection } from "../productSection";
import { valuePatch } from "../saveProductFacts";

describe("the product's value in what Blot reads", () => {
  it("names a subscription's lifetime value as saved on the product", () => {
    const p = buildProductSection({ id: "p", title: "Blot", price_cents: 5900, margin_percent: 75, product_type: "subscription", customer_value_cents: 11800 });
    expect(p.lifetime_value_per_customer_display).toBe("$118");
    expect(p.lifetime_value_source).toMatch(/lifetime value saved on this product.*about 2 payments of \$59/);
    expect(p.missing).not.toContain("customer_lifetime");
  });

  it("names a service's value per customer", () => {
    const p = buildProductSection({ id: "p", title: "Kitchen Remodel", price_cents: 4800000, margin_percent: 30, product_type: "service", customer_value_cents: 4800000 });
    expect(p.value_per_customer_display).toBe("$48,000");
    expect(p.lifetime_value_source).toMatch(/value per customer saved on this product/);
  });
});

// Owner call 2026-11-03: a correction lands, not only the first answer.
describe("saving it from chat", () => {
  it("saves months times price for a subscription, whenever they say it", () => {
    expect(valuePatch({ verified: { subscriber_months: 6 }, priceCents: 5900, productType: "subscription" })).toEqual({ customer_value_cents: 35400 });
  });
  it("saves a service's stated value", () => {
    expect(valuePatch({ verified: { lifetime_value_cents: 540000 }, priceCents: 180000, productType: "service" })).toEqual({ customer_value_cents: 540000 });
  });
  it("refuses less than one payment, and a one-off product", () => {
    expect(valuePatch({ verified: { lifetime_value_cents: 1000 }, priceCents: 5900, productType: "subscription" })).toEqual({});
    expect(valuePatch({ verified: { lifetime_value_cents: 90000 }, priceCents: 4000, productType: "physical_product" })).toEqual({});
  });
});
