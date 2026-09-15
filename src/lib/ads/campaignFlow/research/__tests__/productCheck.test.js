import { describe, it, expect } from "vitest";
import { deriveProductGaps } from "../productCheck";
import { leadsLikelyFor } from "../economicsSection";

const BLOT = { id: "p1", title: "Blot", price_cents: 5900, margin_percent: 75, product_url: "https://blot.dev", product_type: "subscription" };
const ids = (row, intake) => deriveProductGaps(row, { currency: "USD", ...intake }).map((g) => g.id);

describe("deriveProductGaps", () => {
  it("is only the product's own details, never the questions research asks", () => {
    expect(ids({ ...BLOT, price_cents: null, margin_percent: null }, { goal: "more sales" })).toEqual(["price", "margin"]);
    // A subscriber's lifetime and a lead's worth come after research, in the questions.
    expect(ids(BLOT, { goal: "more free trial signups" })).toEqual([]);
  });

  it("asks any campaign for a missing website link, unless leads already go to an Instant Form", () => {
    expect(ids({ ...BLOT, product_url: null }, { goal: "more free trial signups" })).toEqual(["product_url"]);
    expect(ids({ ...BLOT, product_url: null, product_type: "physical_product" }, { goal: "more sales" })).toEqual(["product_url"]);
    expect(ids({ ...BLOT, product_url: null }, { goal: "more free trial signups", lead_destination: "INSTANT_FORM" })).toEqual([]);
  });

  it("has nothing to ask about a product that isn't there", () => {
    expect(deriveProductGaps(null, {})).toEqual([]);
  });
});

describe("leadsLikelyFor", () => {
  it("reads leads from the kind they named, the only kind the product runs, or their goal", () => {
    expect(leadsLikelyFor({ objective: "LEADS" })).toBe(true);
    expect(leadsLikelyFor({ productType: "service" })).toBe(true);
    expect(leadsLikelyFor({ productType: "subscription", goal: "free trial signups" })).toBe(true);
    expect(leadsLikelyFor({ productType: "subscription", goal: "more sales" })).toBe(false);
    expect(leadsLikelyFor({ productType: "physical_product", goal: "signups" })).toBe(false);
  });
});
