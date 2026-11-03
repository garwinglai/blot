import { describe, it, expect } from "vitest";
import { closeRateFor } from "../valuePerResult";
import { closeRatePatch } from "@/lib/ads/campaignFlow/research/saveProductFacts";
import { productPatchForFact } from "@/lib/ai/agents/analyst/tools/factOnProduct";
import { productFacts } from "@/services/analysis/onDemand/confirmedFacts";

// Owner call 2026-11-03: the close rate is saved once, on the product, and read everywhere.
describe("the close rate, saved on the product", () => {
  it("prices on what the owner said in this chat, then the saved rate, else nothing", () => {
    expect(closeRateFor({ intake: { close_rate_pct: 20 }, product: { close_rate_pct: 25 } })).toBe(20);
    expect(closeRateFor({ intake: {}, product: { close_rate_pct: "25.00" } })).toBe(25);
    expect(closeRateFor({ intake: null, product: null })).toBeNull();
    expect(closeRateFor({ product: { close_rate_pct: 150 } })).toBeNull();
  });

  it("is saved from setup whenever stated, for a subscription or a service", () => {
    expect(closeRatePatch({ verified: { close_rate_pct: 25 }, productType: "subscription" })).toEqual({ close_rate_pct: 25 });
    expect(closeRatePatch({ verified: { close_rate_pct: 25 }, productType: "physical_product" })).toEqual({});
    expect(closeRatePatch({ verified: {}, productType: "service" })).toEqual({});
  });

  it("lands on the product when answered in an analysis", () => {
    const sub = { product_type: "subscription", price_cents: 5900 };
    expect(productPatchForFact({ key: "lead_close_rate", value: 0.25, product: sub })).toEqual({ close_rate_pct: 25 });
    expect(productPatchForFact({ key: "retained_periods", value: 6, product: sub })).toEqual({ customer_value_cents: 35400 });
    expect(productPatchForFact({ key: "retained_periods", value: 0.5, product: sub })).toEqual({});
    expect(productPatchForFact({ key: "lead_close_rate", value: 0.25, product: { product_type: "physical_product" } })).toEqual({});
  });

  it("is read by the analysis as a fact from the product, the rate as a ratio", () => {
    const f = productFacts({ product_type: "subscription", close_rate_pct: "25.00", customer_value_cents: 11800 });
    expect(f.lead_close_rate).toMatchObject({ value: 0.25, scope: "product" });
    expect(f.customer_value_cents).toMatchObject({ value: 11800, scope: "product" });
    expect(productFacts({ product_type: "physical_product", customer_value_cents: 11800 })).toEqual({});
  });
});
