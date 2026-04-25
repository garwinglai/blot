import { describe, it, expect } from "vitest";
import { computeProductCohortMetrics } from "../computeProductCohortMetrics";

const PRODUCT_ID = "gid://shopify/Product/A";
const OTHER_PRODUCT = "gid://shopify/Product/B";

function makeCustomer(id, total_spent_cents, orders_count) {
  return { id, email: `${id}@example.com`, total_spent_cents, orders_count };
}

function makeOrder(id, customer_id, productIds) {
  return { id, customer_id, line_items: productIds.map((product_id) => ({ product_id })) };
}

function makeOrderWithPrice(id, customer_id, created_at, lineItems) {
  return {
    id,
    customer_id,
    created_at,
    line_items: lineItems.map(([product_id, unit_price_cents, quantity = 1]) => ({
      product_id, quantity, unit_price_cents, currency_code: "USD",
    })),
  };
}

describe("computeProductCohortMetrics", () => {
  describe("degenerate inputs", () => {
    it("returns empty for missing productId", () => {
      const r = computeProductCohortMetrics(null, [], []);
      expect(r).toEqual({
        cohort_size: 0,
        cohort_repeat_rate: 0,
        cohort_avg_ltv_cents: 0,
        cohort_product_repeat_rate: 0,
        cohort_product_aov_cents: null,
        cohort_product_repeat_interval_days: null,
        cohort_customers: [],
      });
    });

    it("returns empty for non-array orders", () => {
      const r = computeProductCohortMetrics(PRODUCT_ID, null, []);
      expect(r.cohort_size).toBe(0);
    });

    it("returns empty when no orders contain the product", () => {
      const orders = [makeOrder("o1", "c1", [OTHER_PRODUCT])];
      const customers = [makeCustomer("c1", 5000, 2)];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_size).toBe(0);
      expect(r.cohort_customers).toEqual([]);
    });

    it("returns empty when product orders exist but customers list is missing those ids", () => {
      const orders = [makeOrder("o1", "ghost", [PRODUCT_ID])];
      const customers = [makeCustomer("c1", 5000, 2)];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_size).toBe(0);
    });
  });

  describe("cohort membership", () => {
    it("includes customers who bought the product in at least one order", () => {
      const orders = [
        makeOrder("o1", "c1", [PRODUCT_ID]),
        makeOrder("o2", "c2", [OTHER_PRODUCT]),
        makeOrder("o3", "c3", [PRODUCT_ID, OTHER_PRODUCT]),
      ];
      const customers = [
        makeCustomer("c1", 10000, 1),
        makeCustomer("c2", 3000, 1),
        makeCustomer("c3", 25000, 3),
      ];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_size).toBe(2);
      expect(r.cohort_customers.map((c) => c.id).sort()).toEqual(["c1", "c3"]);
    });

    it("deduplicates customers who bought the product multiple times", () => {
      const orders = [
        makeOrder("o1", "c1", [PRODUCT_ID]),
        makeOrder("o2", "c1", [PRODUCT_ID]),
        makeOrder("o3", "c1", [PRODUCT_ID]),
      ];
      const customers = [makeCustomer("c1", 30000, 3)];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_size).toBe(1);
    });

    it("skips orders with null customer_id (guest checkout / incomplete record)", () => {
      const orders = [
        makeOrder("o1", null, [PRODUCT_ID]),
        makeOrder("o2", "c1", [PRODUCT_ID]),
      ];
      const customers = [makeCustomer("c1", 5000, 1)];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_size).toBe(1);
    });
  });

  describe("repeat rate", () => {
    it("is 0 when every cohort member has only one order", () => {
      const orders = [
        makeOrder("o1", "c1", [PRODUCT_ID]),
        makeOrder("o2", "c2", [PRODUCT_ID]),
      ];
      const customers = [
        makeCustomer("c1", 5000, 1),
        makeCustomer("c2", 3000, 1),
      ];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_repeat_rate).toBe(0);
    });

    it("is 1 when every cohort member has >1 order", () => {
      const orders = [
        makeOrder("o1", "c1", [PRODUCT_ID]),
        makeOrder("o2", "c2", [PRODUCT_ID]),
      ];
      const customers = [
        makeCustomer("c1", 10000, 3),
        makeCustomer("c2", 15000, 2),
      ];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_repeat_rate).toBe(1);
    });

    it("is 0.5 when half the cohort repeats", () => {
      const orders = [
        makeOrder("o1", "c1", [PRODUCT_ID]),
        makeOrder("o2", "c2", [PRODUCT_ID]),
      ];
      const customers = [
        makeCustomer("c1", 10000, 3),  // repeater
        makeCustomer("c2", 3000, 1),   // one-time
      ];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_repeat_rate).toBeCloseTo(0.5);
    });
  });

  describe("avg LTV", () => {
    it("averages total_spent_cents across cohort members (account-wide, not product-specific)", () => {
      const orders = [
        makeOrder("o1", "c1", [PRODUCT_ID]),
        makeOrder("o2", "c2", [PRODUCT_ID]),
      ];
      const customers = [
        makeCustomer("c1", 20000, 3),
        makeCustomer("c2", 10000, 1),
      ];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_avg_ltv_cents).toBe(15000);
    });

    it("ignores non-cohort customers' LTV even if they're in the customers list", () => {
      const orders = [makeOrder("o1", "c1", [PRODUCT_ID])];
      const customers = [
        makeCustomer("c1", 5000, 1),
        makeCustomer("c2", 99999999, 10),  // huge LTV but never bought product
      ];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_avg_ltv_cents).toBe(5000);
    });

    it("handles zero-LTV cohort members without divide-by-zero", () => {
      const orders = [makeOrder("o1", "c1", [PRODUCT_ID])];
      const customers = [makeCustomer("c1", 0, 1)];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_avg_ltv_cents).toBe(0);
      expect(r.cohort_size).toBe(1);
    });
  });

  describe("cohort_product_repeat_rate (product-scoped)", () => {
    it("counts repeaters as cohort members with ≥2 orders containing THIS product", () => {
      const orders = [
        makeOrder("o1", "c1", [PRODUCT_ID]),
        makeOrder("o2", "c1", [PRODUCT_ID]),  // c1 re-bought this product
        makeOrder("o3", "c2", [PRODUCT_ID]),
        makeOrder("o4", "c2", [OTHER_PRODUCT]),  // c2 bought another product, NOT a product-repeat
      ];
      const customers = [
        makeCustomer("c1", 10000, 2),
        makeCustomer("c2", 5000, 2),  // account-wide repeater, but NOT a product repeater
      ];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_size).toBe(2);
      expect(r.cohort_repeat_rate).toBeCloseTo(1);           // both have orders_count > 1
      expect(r.cohort_product_repeat_rate).toBeCloseTo(0.5); // only c1 re-bought this product
    });
  });

  describe("cohort_product_aov_cents (product-scoped)", () => {
    it("averages revenue per cohort order containing this product", () => {
      const orders = [
        makeOrderWithPrice("o1", "c1", "2026-01-01T00:00:00Z", [[PRODUCT_ID, 4000, 1]]),
        makeOrderWithPrice("o2", "c1", "2026-02-01T00:00:00Z", [[PRODUCT_ID, 6000, 1]]),
      ];
      const customers = [makeCustomer("c1", 10000, 2)];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_product_aov_cents).toBe(5000);  // ($40 + $60) / 2
    });

    it("multiplies by quantity for line items", () => {
      const orders = [
        makeOrderWithPrice("o1", "c1", "2026-01-01T00:00:00Z", [[PRODUCT_ID, 2000, 3]]),
      ];
      const customers = [makeCustomer("c1", 6000, 1)];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_product_aov_cents).toBe(6000);  // $20 × 3 units
    });

    it("returns null when no priced line items exist", () => {
      const orders = [makeOrder("o1", "c1", [PRODUCT_ID])];  // no price fields
      const customers = [makeCustomer("c1", 5000, 1)];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_product_aov_cents).toBeNull();
    });
  });

  describe("cohort_product_repeat_interval_days (product-scoped)", () => {
    it("is the median days between consecutive product purchases for repeaters", () => {
      const orders = [
        makeOrderWithPrice("o1", "c1", "2026-01-01T00:00:00Z", [[PRODUCT_ID, 4000]]),
        makeOrderWithPrice("o2", "c1", "2026-02-01T00:00:00Z", [[PRODUCT_ID, 4000]]),  // 31 day gap
        makeOrderWithPrice("o3", "c2", "2026-01-01T00:00:00Z", [[PRODUCT_ID, 4000]]),
        makeOrderWithPrice("o4", "c2", "2026-04-01T00:00:00Z", [[PRODUCT_ID, 4000]]),  // 90 day gap
      ];
      const customers = [
        makeCustomer("c1", 8000, 2),
        makeCustomer("c2", 8000, 2),
      ];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      // Gaps: 31 and 90 → median = (31 + 90) / 2 = 60.5 → rounds to 61
      expect(r.cohort_product_repeat_interval_days).toBe(61);
    });

    it("is null when no cohort member repeated", () => {
      const orders = [
        makeOrderWithPrice("o1", "c1", "2026-01-01T00:00:00Z", [[PRODUCT_ID, 4000]]),
      ];
      const customers = [makeCustomer("c1", 4000, 1)];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_product_repeat_interval_days).toBeNull();
    });

    it("is null when timestamps are missing on repeat orders", () => {
      const orders = [
        makeOrder("o1", "c1", [PRODUCT_ID]),  // no created_at
        makeOrder("o2", "c1", [PRODUCT_ID]),
      ];
      const customers = [makeCustomer("c1", 8000, 2)];
      const r = computeProductCohortMetrics(PRODUCT_ID, orders, customers);
      expect(r.cohort_product_repeat_interval_days).toBeNull();
    });
  });
});
