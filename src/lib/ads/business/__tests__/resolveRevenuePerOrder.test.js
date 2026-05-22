import { describe, it, expect } from "vitest";
import {
  resolveRevenuePerOrder,
  describeRevenueSource,
} from "../resolveRevenuePerOrder";

describe("resolveRevenuePerOrder", () => {
  describe("cascade order", () => {
    it("prefers past-campaign AOV override over everything", () => {
      const r = resolveRevenuePerOrder({
        override: { cents: 12000, campaign_name: "Spring Push" },
        product: { aov_cents: 9000, price_cents: 7500 },
      });
      expect(r.cents).toBe(12000);
      expect(r.source).toBe("past_campaign_aov");
      expect(r.provenance.campaign_name).toBe("Spring Push");
    });

    it("falls to product.aov_cents when no override", () => {
      const r = resolveRevenuePerOrder({
        product: { aov_cents: 9000, price_cents: 7500 },
      });
      expect(r.cents).toBe(9000);
      expect(r.source).toBe("product_basket_aov");
      expect(r.provenance).toBeUndefined();
    });

    it("falls to product.price_cents when product.aov_cents is missing", () => {
      const r = resolveRevenuePerOrder({
        product: { price_cents: 7500 },
      });
      expect(r.cents).toBe(7500);
      expect(r.source).toBe("product_price");
    });

    it("falls to product.price_cents when product.aov_cents is null or 0", () => {
      expect(
        resolveRevenuePerOrder({
          product: { aov_cents: null, price_cents: 5000 },
        }).source,
      ).toBe("product_price");
      expect(
        resolveRevenuePerOrder({
          product: { aov_cents: 0, price_cents: 5000 },
        }).source,
      ).toBe("product_price");
    });

    it("returns null when no signal at all", () => {
      expect(resolveRevenuePerOrder({})).toBeNull();
      expect(
        resolveRevenuePerOrder({ override: null, product: null }),
      ).toBeNull();
      expect(
        resolveRevenuePerOrder({
          product: { aov_cents: null, price_cents: null },
        }),
      ).toBeNull();
    });
  });

  describe("override validation", () => {
    it("ignores override with invalid cents (zero, negative, NaN, missing)", () => {
      const product = { aov_cents: 9000, price_cents: 7500 };
      expect(
        resolveRevenuePerOrder({ override: { cents: 0 }, product }).source,
      ).toBe("product_basket_aov");
      expect(
        resolveRevenuePerOrder({ override: { cents: -100 }, product }).source,
      ).toBe("product_basket_aov");
      expect(
        resolveRevenuePerOrder({ override: { cents: NaN }, product }).source,
      ).toBe("product_basket_aov");
      expect(
        resolveRevenuePerOrder({ override: {}, product }).source,
      ).toBe("product_basket_aov");
    });
  });

  describe("provenance pass-through", () => {
    it("carries the full override object on past_campaign_aov", () => {
      const override = {
        cents: 12000,
        sample: 47,
        window_days: 30,
        campaign_id: "abc",
        campaign_name: "Spring Push",
        synced_at: "2026-05-20T00:00:00Z",
      };
      const r = resolveRevenuePerOrder({ override });
      expect(r.provenance).toEqual(override);
    });
  });

  describe("describeRevenueSource", () => {
    it("names each source in plain English", () => {
      expect(
        describeRevenueSource("past_campaign_aov", { campaign_name: "Q1" }),
      ).toBe('past Meta campaign "Q1"');
      expect(describeRevenueSource("past_campaign_aov")).toBe(
        "past Meta campaign",
      );
      expect(describeRevenueSource("product_basket_aov")).toBe(
        "basket AOV from your order history",
      );
      expect(describeRevenueSource("product_price")).toBe(
        "product list price",
      );
    });
  });

  describe("Collection Snowboard: Liquid case", () => {
    it("uses product basket AOV when present (e.g. snowboard + bindings basket)", () => {
      // Snowboard lists at $750 but baskets typically include bindings →
      // basket AOV is $920. Use basket AOV for break-even, NOT $750.
      const r = resolveRevenuePerOrder({
        product: {
          aov_cents: 92000, // $920 basket
          price_cents: 75000, // $750 unit
        },
      });
      expect(r.cents).toBe(92000);
      expect(r.source).toBe("product_basket_aov");
    });

    it("falls to product price when basket AOV not yet computed (no order history)", () => {
      const r = resolveRevenuePerOrder({
        product: { price_cents: 75000 },
      });
      expect(r.cents).toBe(75000);
      expect(r.source).toBe("product_price");
    });
  });
});
