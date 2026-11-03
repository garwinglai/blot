import { describe, it, expect } from "vitest";
import { buildProductSection } from "../productSection";

// Dogfood 2026-11-03: "$118 revenue per order, break-even $88.50 per sale" on a $59 plan, unsourced.
describe("a subscription priced on its saved lifetime value", () => {
  const row = { id: "p", title: "Blot", price_cents: 5900, margin_percent: 75, product_type: "subscription" };

  it("names it per paying customer, with how many payments and where it is saved", () => {
    const p = buildProductSection({ ...row, customer_value_cents: 11800 });
    expect(p.lifetime_value_per_customer_display).toBe("$118");
    expect(p.break_even_per_customer_display).toBe("$88.50");
    expect(p.lifetime_value_source).toMatch(/saved on this product \(they can change it in the product panel\), about 2 payments of \$59/);
    expect(p.break_even_per_sale_display).toBeUndefined();
  });

  it("keeps per-sale wording for a product priced on one sale", () => {
    const p = buildProductSection({ ...row, product_type: "physical_product", customer_value_cents: 11800 });
    expect(p.break_even_per_sale_display).toBe("$44.25");
    expect(p.lifetime_value_per_customer_display).toBeUndefined();
  });

  it("has no value when none is saved on the product", () => {
    const p = buildProductSection(row, { statedLtvCents: 11800 });
    expect(p.revenue_basis).toBe("product_price");
    expect(p.missing).toContain("customer_lifetime");
  });
});
