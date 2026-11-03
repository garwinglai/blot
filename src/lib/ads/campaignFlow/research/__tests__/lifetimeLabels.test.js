import { describe, it, expect } from "vitest";
import { buildProductSection } from "../productSection";

// Dogfood 2026-11-03: "$118 revenue per order, break-even $88.50 per sale" on a $59 plan, unsourced.
describe("a subscription priced on its saved lifetime value", () => {
  const row = { id: "p", title: "Blot", price_cents: 5900, margin_percent: 75, product_type: "subscription" };

  it("names it per paying customer, with how many payments and when it was saved", () => {
    const p = buildProductSection(row, { statedLtvCents: 11800, statedLtvAt: "2026-09-28T20:56:11Z" });
    expect(p.lifetime_value_per_customer_display).toBe("$118");
    expect(p.break_even_per_customer_display).toBe("$88.50");
    expect(p.lifetime_value_source).toMatch(/saved on their account on Sep 28, 2026, about 2 payments of \$59/);
    expect(p.break_even_per_sale_display).toBeUndefined();
  });

  it("keeps per-sale wording for a product priced on one sale", () => {
    const p = buildProductSection({ ...row, product_type: "physical_product" }, { statedLtvCents: 11800 });
    expect(p.break_even_per_sale_display).toBe("$44.25");
    expect(p.lifetime_value_per_customer_display).toBeUndefined();
  });
});
