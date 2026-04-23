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

describe("computeProductCohortMetrics", () => {
  describe("degenerate inputs", () => {
    it("returns empty for missing productId", () => {
      const r = computeProductCohortMetrics(null, [], []);
      expect(r).toEqual({ cohort_size: 0, cohort_repeat_rate: 0, cohort_avg_ltv_cents: 0, cohort_customers: [] });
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
});
