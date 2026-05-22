/**
 * intakeDispatch — pure-predicate unit tests.
 *
 * The dispatch handlers themselves wire heavy Supabase chains and are
 * better covered by integration tests. This file pins the predicates
 * extracted for unit testing — at the moment, just productEconomicsCompleteOnRow,
 * which gates the product-pick auto-ack used to mark the PlanningPill's
 * "Product economics" row filled when the chosen product has all five
 * economics fields on file (price / AOV / margin / URL / type).
 *
 * Mirrors the server-side virtual-gate predicate in
 * src/lib/ai/agents/strategist/resolvers.js (productEconomicsIncomplete) —
 * if the strategist module's logic changes, this test should also be
 * updated so the auto-ack path stays aligned with the gate.
 */

import { describe, it, expect } from "vitest";
import { productEconomicsCompleteOnRow } from "../intakeDispatch";

describe("productEconomicsCompleteOnRow", () => {
  const complete = {
    id: "p1",
    price_cents: 80000,
    aov_cents: 90000,
    margin_percent: 30,
    product_type: "physical_product",
    product_url: "https://example.com/board",
  };

  it("returns true when every economics field is present", () => {
    expect(productEconomicsCompleteOnRow(complete)).toBe(true);
  });

  it("returns false for null / undefined rows", () => {
    expect(productEconomicsCompleteOnRow(null)).toBe(false);
    expect(productEconomicsCompleteOnRow(undefined)).toBe(false);
  });

  it("returns false when price_cents missing or zero", () => {
    expect(productEconomicsCompleteOnRow({ ...complete, price_cents: null })).toBe(false);
    expect(productEconomicsCompleteOnRow({ ...complete, price_cents: 0 })).toBe(false);
  });

  it("returns false when aov_cents missing or zero", () => {
    expect(productEconomicsCompleteOnRow({ ...complete, aov_cents: null })).toBe(false);
    expect(productEconomicsCompleteOnRow({ ...complete, aov_cents: 0 })).toBe(false);
  });

  it("returns false when margin_percent missing or zero", () => {
    expect(productEconomicsCompleteOnRow({ ...complete, margin_percent: null })).toBe(false);
    expect(productEconomicsCompleteOnRow({ ...complete, margin_percent: 0 })).toBe(false);
  });

  it("returns false when product_url is missing or empty", () => {
    expect(productEconomicsCompleteOnRow({ ...complete, product_url: null })).toBe(false);
    expect(productEconomicsCompleteOnRow({ ...complete, product_url: "" })).toBe(false);
    expect(productEconomicsCompleteOnRow({ ...complete, product_url: "   " })).toBe(false);
  });

  it("returns false when product_type is missing or unknown", () => {
    expect(productEconomicsCompleteOnRow({ ...complete, product_type: null })).toBe(false);
    expect(productEconomicsCompleteOnRow({ ...complete, product_type: "" })).toBe(false);
    expect(productEconomicsCompleteOnRow({ ...complete, product_type: "widget" })).toBe(false);
  });

  it("accepts each valid product_type", () => {
    for (const t of ["physical_product", "digital_product", "service", "subscription"]) {
      expect(productEconomicsCompleteOnRow({ ...complete, product_type: t })).toBe(true);
    }
  });
});
