import { describe, it, expect } from "vitest";
import {
  resolveRevenuePerOrder,
  describeRevenueSource,
} from "../resolveRevenuePerOrder";

describe("resolveRevenuePerOrder", () => {
  describe("cascade order", () => {
    it("prefers a measured/override AOV over everything", () => {
      const r = resolveRevenuePerOrder({
        override: { cents: 12000, campaign_name: "Spring Push" },
        product: { aov_cents: 9000, price_cents: 7500 },
      });
      expect(r.cents).toBe(12000);
      expect(r.source).toBe("past_campaign_aov");
      expect(r.provenance.campaign_name).toBe("Spring Push");
    });

    it("DEFAULTS to unit price, NOT the shopify_basket AOV", () => {
      // A basket AOV ($90) exists but its source is the store basket proxy — it
      // must NOT drive break-even. Falls to the advertised unit price ($75).
      const r = resolveRevenuePerOrder({
        product: { aov_cents: 9000, aov_source: "shopify_basket", price_cents: 7500 },
      });
      expect(r.cents).toBe(7500);
      expect(r.source).toBe("product_price");
    });

    it("does NOT use a user_manual product AOV for break-even (wrong population for cold)", () => {
      // Even an owner-entered AOV is a store/basket average, not cold-first-order
      // value. Break-even keys on unit price; the per-plan override is the lever.
      const r = resolveRevenuePerOrder({
        product: { aov_cents: 9000, aov_source: "user_manual", price_cents: 7500 },
      });
      expect(r.cents).toBe(7500);
      expect(r.source).toBe("product_price");
    });

    it("defaults to unit price regardless of aov_source", () => {
      const r = resolveRevenuePerOrder({
        product: { aov_cents: 9000, price_cents: 7500 },
      });
      expect(r.source).toBe("product_price");
    });

    it("falls to unit price when aov_cents is null or 0", () => {
      expect(
        resolveRevenuePerOrder({ product: { aov_cents: null, price_cents: 5000 } }).source,
      ).toBe("product_price");
      expect(
        resolveRevenuePerOrder({ product: { aov_cents: 0, price_cents: 5000 } }).source,
      ).toBe("product_price");
    });

    it("uses basket AOV ONLY as a last resort when there's no price", () => {
      const r = resolveRevenuePerOrder({
        product: { aov_cents: 9000, aov_source: "shopify_basket", price_cents: null },
      });
      expect(r.cents).toBe(9000);
      expect(r.source).toBe("product_basket_aov");
    });

    it("returns null when no signal at all", () => {
      expect(resolveRevenuePerOrder({})).toBeNull();
      expect(resolveRevenuePerOrder({ override: null, product: null })).toBeNull();
      expect(
        resolveRevenuePerOrder({ product: { aov_cents: null, price_cents: null } }),
      ).toBeNull();
    });
  });

  describe("override validation", () => {
    it("ignores an override with invalid cents and falls to unit price", () => {
      const product = { aov_cents: 9000, aov_source: "shopify_basket", price_cents: 7500 };
      expect(resolveRevenuePerOrder({ override: { cents: 0 }, product }).source).toBe("product_price");
      expect(resolveRevenuePerOrder({ override: { cents: -100 }, product }).source).toBe("product_price");
      expect(resolveRevenuePerOrder({ override: { cents: NaN }, product }).source).toBe("product_price");
      expect(resolveRevenuePerOrder({ override: {}, product }).source).toBe("product_price");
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
      expect(describeRevenueSource("past_campaign_aov", { campaign_name: "Q1" })).toBe('past Meta campaign "Q1"');
      expect(describeRevenueSource("past_campaign_aov")).toBe("past Meta campaign");
      expect(describeRevenueSource("product_basket_aov")).toBe("basket AOV from your order history");
      expect(describeRevenueSource("product_price")).toBe("product unit price");
    });
  });

  describe("Ellie Pad case (the reported bug)", () => {
    it("uses the $34.95 unit price for break-even, NOT the $99 shopify basket AOV", () => {
      const r = resolveRevenuePerOrder({
        product: { aov_cents: 9900, aov_source: "shopify_basket", price_cents: 3495 },
      });
      expect(r.cents).toBe(3495);
      expect(r.source).toBe("product_price");
    });

    it("uses unit price even when Ellie Pad's AOV was hand-entered (user_manual)", () => {
      // The real dogfood case: aov_source is user_manual, but a hand-typed store
      // AOV is still the wrong population for cold — break-even keys on $34.95.
      const r = resolveRevenuePerOrder({
        product: { aov_cents: 9900, aov_source: "user_manual", price_cents: 3495 },
      });
      expect(r.cents).toBe(3495);
      expect(r.source).toBe("product_price");
    });

    it("still lets an explicit per-plan override raise the value", () => {
      const r = resolveRevenuePerOrder({
        override: { cents: 6000 },
        product: { aov_cents: 9900, aov_source: "user_manual", price_cents: 3495 },
      });
      expect(r.cents).toBe(6000);
      expect(r.source).toBe("past_campaign_aov");
    });
  });
});
