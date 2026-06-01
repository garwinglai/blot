/**
 * Pure-logic tests for PlanningPill state computation. Field schema mirrors
 * the strategist's intake-submit writes (see fields.js + ActiveCardPill).
 */

import { describe, it, expect } from "vitest";
import { computePillState, isFilled, REQUIRED_FIELDS, buildPillFields } from "../pillState";

describe("isFilled (generic existence helper)", () => {
  it("treats null/undefined/empty as unfilled", () => {
    expect(isFilled(null)).toBe(false);
    expect(isFilled(undefined)).toBe(false);
    expect(isFilled("")).toBe(false);
    expect(isFilled([])).toBe(false);
    expect(isFilled({})).toBe(false);
  });

  it("treats real values as filled", () => {
    expect(isFilled("x")).toBe(true);
    expect(isFilled(0)).toBe(true);
    expect(isFilled({ id: "p1" })).toBe(true);
  });
});

describe("computePillState", () => {
  it("returns null when workingDraft is missing", () => {
    expect(computePillState(null)).toBe(null);
    expect(computePillState(undefined)).toBe(null);
  });

  it("counts 0/3 when no inputs", () => {
    const out = computePillState({ user_inputs: {} });
    expect(out.filled).toBe(0);
    expect(out.total).toBe(3);
    expect(out.isComplete).toBe(false);
  });

  it("product_pricing is filled only when the ack matches the chosen product", () => {
    // Acked for a different product than the one chosen → not filled.
    const wrongProduct = computePillState({
      user_inputs: {
        product_id_choice: "p1",
        aov_acked_for_product: { p2: "x" },
      },
    });
    expect(wrongProduct.fields.find((f) => f.key === "product_pricing").filled).toBe(false);

    // Acked for the chosen product → filled.
    const matched = computePillState({
      user_inputs: {
        product_id_choice: "p1",
        aov_acked_for_product: { p1: "x" },
      },
    });
    expect(matched.fields.find((f) => f.key === "product_pricing").filled).toBe(true);

    // No product chosen yet → can't be filled.
    const noProduct = computePillState({
      user_inputs: { aov_acked_for_product: { p1: "x" } },
    });
    expect(noProduct.fields.find((f) => f.key === "product_pricing").filled).toBe(false);
  });

  it("counts product as filled when product_id_choice is set", () => {
    const out = computePillState({
      title: "X",
      user_inputs: { product_id_choice: "p1" },
    });
    expect(out.filled).toBe(1);
    expect(out.fields.find((f) => f.key === "product_id_choice").filled).toBe(true);
    expect(out.fields.find((f) => f.key === "budget_intent").filled).toBe(false);
  });

  it("budget is only filled when budget_intent.confirmed_at is set", () => {
    const stagedOnly = computePillState({
      user_inputs: { budget_intent: { staged_at: "x" } },
    });
    expect(stagedOnly.fields.find((f) => f.key === "budget_intent").filled).toBe(false);

    const confirmed = computePillState({
      user_inputs: { budget_intent: { confirmed_at: "x" } },
    });
    expect(confirmed.fields.find((f) => f.key === "budget_intent").filled).toBe(true);
  });

  it("marks complete when all required fields are set", () => {
    const out = computePillState({
      user_inputs: {
        product_id_choice: "p1",
        aov_acked_for_product: { p1: "x" },
        budget_intent: { confirmed_at: "x" },
        customer_list_choice: "cold_prospecting",
        geo_intent: { country_code: "US" },
      },
    });
    expect(out.isComplete).toBe(true);
    expect(out.filled).toBe(out.total);
  });

  it("falls back to 'Untitled plan' when title is missing", () => {
    const out = computePillState({ user_inputs: {} });
    expect(out.title).toBe("Untitled plan");
  });
});

describe("schema alignment with agent state helpers", () => {
  it("required field keys match server REQUIRED_FIELDS, with product_pricing inserted after product", async () => {
    // Pill is a superset of server REQUIRED_FIELDS — it adds the
    // product_pricing virtual gate (which writes to the products table
    // server-side, not user_inputs, so it isn't in server REQUIRED_FIELDS).
    // The pill row is checked off via the aov_acked_for_product timestamp
    // the pricing card writes to user_inputs on submit.
    const { REQUIRED_FIELDS: serverFields } = await import("@/lib/ai/agents/blot/stateHelpers");
    const pillKeys = REQUIRED_FIELDS.map((f) => f.key);
    const pillKeysWithoutVirtual = pillKeys.filter((k) => k !== "product_pricing");
    expect(pillKeysWithoutVirtual).toEqual(serverFields);
    // Order: product_pricing sits right after product_id_choice.
    const productIdx = pillKeys.indexOf("product_id_choice");
    const pricingIdx = pillKeys.indexOf("product_pricing");
    expect(pricingIdx).toBe(productIdx + 1);
  });
});

describe("conditional sub_niche row", () => {
  it("omits sub_niche row for industries without subNiche disambiguation", () => {
    // Fashion has no subNiche in playbooks/industriesMeta.js.
    const fields = buildPillFields("Fashion & Apparel");
    const keys = fields.map((f) => f.key);
    expect(keys).not.toContain("sub_niche_choice");
    expect(fields.length).toBe(3);
  });

  it("omits sub_niche row when industry label is missing", () => {
    const fields = buildPillFields(null);
    expect(fields.map((f) => f.key)).not.toContain("sub_niche_choice");
  });

  it("inserts sub_niche row between product economics and budget for SAC-disambiguating industries", () => {
    // Real Estate, Finance, Legal, Mobile Apps & Games, Automotive Services,
    // Nonprofit are the six industries with a subNiche definition. Picking
    // Real Estate as the canonical example. Anchored on product_pricing now
    // that geo/audience are no longer pill rows.
    const fields = buildPillFields("Real Estate");
    const keys = fields.map((f) => f.key);
    expect(keys).toContain("sub_niche_choice");
    const pricingIdx = keys.indexOf("product_pricing");
    const subIdx = keys.indexOf("sub_niche_choice");
    const budgetIdx = keys.indexOf("budget_intent");
    expect(subIdx).toBe(pricingIdx + 1);
    expect(budgetIdx).toBe(subIdx + 1);
  });

  it("computePillState totals reflect the conditional row", () => {
    // No industry → 3 total (Product, Product economics, Budget)
    const plain = computePillState({ user_inputs: {} });
    expect(plain.total).toBe(3);

    // SAC-disambiguating industry → 4 total
    const sac = computePillState({ user_inputs: {} }, { industryLabel: "Real Estate" });
    expect(sac.total).toBe(4);
    expect(sac.fields.find((f) => f.key === "sub_niche_choice").filled).toBe(false);
  });

  it("sub_niche row fills when user_inputs.sub_niche_choice is set", () => {
    const out = computePillState(
      { user_inputs: { sub_niche_choice: "residential" } },
      { industryLabel: "Real Estate" },
    );
    expect(out.fields.find((f) => f.key === "sub_niche_choice").filled).toBe(true);
  });
});
