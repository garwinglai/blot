/**
 * Pure-logic tests for PlanningPill state computation.
 * The component itself renders this state; no DOM rendering needed here.
 */

import { describe, it, expect } from "vitest";
import { computePillState, isFilled, REQUIRED_FIELD_LABELS } from "../pillState";

describe("isFilled", () => {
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
    expect(isFilled(["a"])).toBe(true);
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

  it("counts filled required fields", () => {
    const out = computePillState({
      title: "X",
      user_inputs: {
        product_id_choice: { id: "p1" },
        budget_choice: { daily_cents: 5000 },
      },
    });
    expect(out.filled).toBe(2);
    expect(out.title).toBe("X");
    expect(out.fields.find((f) => f.key === "product_id_choice").filled).toBe(true);
    expect(out.fields.find((f) => f.key === "audience_choice").filled).toBe(false);
  });

  it("marks complete when all required fields are set", () => {
    const out = computePillState({
      user_inputs: {
        product_id_choice: "p1",
        budget_choice: { daily_cents: 5000 },
        audience_choice: "broad",
        geo_choice: "US",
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
    const { REQUIRED_FIELDS } = await import("@/lib/ai/agents/blot/stateHelpers");
    const pillKeys = REQUIRED_FIELD_LABELS.map(([k]) => k);
    expect(pillKeys).toEqual(REQUIRED_FIELDS);
  });
});
