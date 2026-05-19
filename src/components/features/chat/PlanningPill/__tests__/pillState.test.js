/**
 * Pure-logic tests for PlanningPill state computation. Field schema mirrors
 * the strategist's intake-submit writes (see fields.js + ActiveCardPill).
 */

import { describe, it, expect } from "vitest";
import { computePillState, isFilled, REQUIRED_FIELDS } from "../pillState";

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

  it("counts 0/4 when no inputs", () => {
    const out = computePillState({ user_inputs: {} });
    expect(out.filled).toBe(0);
    expect(out.total).toBe(4);
    expect(out.isComplete).toBe(false);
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
  it("required field keys match the server-side REQUIRED_FIELDS list", async () => {
    const { REQUIRED_FIELDS: serverFields } = await import("@/lib/ai/agents/blot/stateHelpers");
    const pillKeys = REQUIRED_FIELDS.map((f) => f.key);
    expect(pillKeys).toEqual(serverFields);
  });
});
