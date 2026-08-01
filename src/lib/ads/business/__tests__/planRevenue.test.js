import { describe, it, expect } from "vitest";
import { planRevenuePerOrderCents } from "../planRevenue";

describe("planRevenuePerOrderCents — break-even revenue reader", () => {
  it("prefers the honest revenue_per_order_cents field", () => {
    expect(
      planRevenuePerOrderCents({ revenue_per_order_cents: 3495, aov_cents: 9900 }),
    ).toBe(3495);
  });

  it("reads it from a nested economics object", () => {
    expect(
      planRevenuePerOrderCents({ economics: { revenue_per_order_cents: 3495, aov_cents: 9900 } }),
    ).toBe(3495);
  });

  it("falls back to legacy aov_cents for pre-split plans", () => {
    // Old plans stuffed the resolved break-even value into aov_cents.
    expect(planRevenuePerOrderCents({ aov_cents: 3495 })).toBe(3495);
    expect(planRevenuePerOrderCents({ economics: { aov_cents: 3495 } })).toBe(3495);
  });

  it("never returns the true basket AOV when a revenue_per_order is present", () => {
    // The whole point: a $99 basket must not drive break-even when the unit
    // price ($34.95) is the honest per-order revenue.
    expect(
      planRevenuePerOrderCents({ revenue_per_order_cents: 3495, aov_cents: 9900, price_cents: 3495 }),
    ).toBe(3495);
  });

  it("returns null on empty / non-positive / bad input", () => {
    expect(planRevenuePerOrderCents(null)).toBeNull();
    expect(planRevenuePerOrderCents({})).toBeNull();
    expect(planRevenuePerOrderCents({ revenue_per_order_cents: 0 })).toBeNull();
    expect(planRevenuePerOrderCents({ aov_cents: -5 })).toBeNull();
  });
});
