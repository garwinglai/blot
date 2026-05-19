/**
 * Pure state-helper tests. These are the safety net under the entire
 * intake flow — if these break, the unified agent will misbehave.
 */

import { describe, it, expect } from "vitest";
import {
  advanceWorkingDraft,
  resetDetourCount,
  incrementDetourCount,
  nextRequiredField,
  isIntakeComplete,
  missingRequiredFields,
  cardForNextField,
  composePrefilled,
} from "../stateHelpers";

describe("advanceWorkingDraft", () => {
  it("creates a new draft when given null", () => {
    const out = advanceWorkingDraft(null, { budget_intent: { confirmed_at: "x" } });
    expect(out.user_inputs.budget_intent).toEqual({ confirmed_at: "x" });
    expect(out.history).toHaveLength(1);
    expect(out.history[0].fields).toEqual(["budget_intent"]);
  });

  it("merges fields into user_inputs without dropping existing fields", () => {
    const draft = advanceWorkingDraft(null, { budget_intent: { confirmed_at: "x" } });
    const out = advanceWorkingDraft(draft, { customer_list_choice: "cold_prospecting" });
    expect(out.user_inputs.budget_intent).toEqual({ confirmed_at: "x" });
    expect(out.user_inputs.customer_list_choice).toBe("cold_prospecting");
  });

  it("splits top-level keys (title) from field keys (user_inputs)", () => {
    const out = advanceWorkingDraft(null, {
      title: "Spring Sale",
      budget_intent: { confirmed_at: "x" },
    });
    expect(out.title).toBe("Spring Sale");
    expect(out.user_inputs.budget_intent).toEqual({ confirmed_at: "x" });
    expect(out.user_inputs.title).toBeUndefined();
  });

  it("does not mutate the input draft", () => {
    const draft = advanceWorkingDraft(null, { budget_intent: { confirmed_at: "x" } });
    const before = JSON.stringify(draft);
    advanceWorkingDraft(draft, { customer_list_choice: "cold_prospecting" });
    expect(JSON.stringify(draft)).toBe(before);
  });

  it("caps history at 50 entries", () => {
    let draft = null;
    for (let i = 0; i < 60; i++) {
      draft = advanceWorkingDraft(draft, { budget_intent: { confirmed_at: `t${i}` } });
    }
    expect(draft.history).toHaveLength(50);
  });

  it("records last_intake_card when provided", () => {
    const out = advanceWorkingDraft(null, { budget_intent: { confirmed_at: "x" } }, { lastIntakeCard: "budget_schedule" });
    expect(out.last_intake_card).toBe("budget_schedule");
  });
});

describe("detour count", () => {
  it("increments and resets", () => {
    const a = advanceWorkingDraft(null, {});
    const b = incrementDetourCount(a);
    const c = incrementDetourCount(b);
    expect(c.detour_count).toBe(2);
    const d = resetDetourCount(c);
    expect(d.detour_count).toBe(0);
  });

  it("handles null safely", () => {
    expect(incrementDetourCount(null)).toBe(null);
    expect(resetDetourCount(null)).toBe(null);
  });
});

describe("nextRequiredField", () => {
  it("returns first required field when draft is empty", () => {
    expect(nextRequiredField(null)).toBe("product_id_choice");
    expect(nextRequiredField({})).toBe("product_id_choice");
  });

  it("walks through required fields in order", () => {
    let draft = advanceWorkingDraft(null, { product_id_choice: { id: "p1" } });
    expect(nextRequiredField(draft)).toBe("budget_intent");
    draft = advanceWorkingDraft(draft, { budget_intent: { confirmed_at: "x" } });
    expect(nextRequiredField(draft)).toBe("customer_list_choice");
    draft = advanceWorkingDraft(draft, { customer_list_choice: "cold_prospecting" });
    expect(nextRequiredField(draft)).toBe("geo_intent");
    draft = advanceWorkingDraft(draft, { geo_intent: { country_code: "US" } });
    expect(nextRequiredField(draft)).toBe(null);
  });

  it("budget_intent without confirmed_at is treated as unset", () => {
    // Staged budget — card surfaced but user hasn't submitted yet.
    const draft = advanceWorkingDraft(null, {
      product_id_choice: "p1",
      budget_intent: { staged_at: "x" },
    });
    expect(nextRequiredField(draft)).toBe("budget_intent");
  });
});

describe("isIntakeComplete + missingRequiredFields", () => {
  it("is false when any required field is missing", () => {
    expect(isIntakeComplete(null)).toBe(false);
    const draft = advanceWorkingDraft(null, {
      product_id_choice: "p1",
      budget_intent: { confirmed_at: "x" },
    });
    expect(isIntakeComplete(draft)).toBe(false);
    expect(missingRequiredFields(draft)).toEqual(["customer_list_choice", "geo_intent"]);
  });

  it("is true once all required fields are set", () => {
    const draft = advanceWorkingDraft(null, {
      product_id_choice: "p1",
      budget_intent: { confirmed_at: "x" },
      customer_list_choice: "cold_prospecting",
      geo_intent: { country_code: "US" },
    });
    expect(isIntakeComplete(draft)).toBe(true);
    expect(missingRequiredFields(draft)).toEqual([]);
  });
});

describe("cardForNextField", () => {
  it("maps the next required field to its intake card name", () => {
    expect(cardForNextField(null)).toBe("product_pick");
    const draft = advanceWorkingDraft(null, { product_id_choice: "p1" });
    expect(cardForNextField(draft)).toBe("budget_schedule");
  });

  it("returns null when intake is complete", () => {
    const draft = advanceWorkingDraft(null, {
      product_id_choice: "p1",
      budget_intent: { confirmed_at: "x" },
      customer_list_choice: "cold_prospecting",
      geo_intent: { country_code: "US" },
    });
    expect(cardForNextField(draft)).toBe(null);
  });
});

describe("composePrefilled", () => {
  it("prefills product_id_choice from a single @-mention", () => {
    const out = composePrefilled(null, {
      mentions: { products: [{ id: "p1", title: "Hoodie" }] },
    });
    expect(out.user_inputs.product_id_choice).toBe("p1");
  });

  it("does NOT prefill when multiple products are mentioned", () => {
    const out = composePrefilled(null, {
      mentions: { products: [{ id: "p1" }, { id: "p2" }] },
    });
    expect(out?.user_inputs?.product_id_choice).toBeUndefined();
  });

  it("does NOT prefill geo or pixel (deferred — shape verification needed)", () => {
    const out = composePrefilled(null, {
      brandKit: { shop_country: "US" },
      metaIntegration: { metadata: { pixel_id: "abc-123" } },
    });
    expect(out?.user_inputs?.geo_intent).toBeUndefined();
    expect(out?.user_inputs?.pixel_id_choice).toBeUndefined();
  });

  it("does not overwrite an existing user-supplied product", () => {
    const draft = advanceWorkingDraft(null, { product_id_choice: "user-picked" });
    const out = composePrefilled(draft, {
      mentions: { products: [{ id: "different", title: "Other" }] },
    });
    expect(out.user_inputs.product_id_choice).toBe("user-picked");
  });

  it("returns existing draft when no prefills apply", () => {
    const draft = advanceWorkingDraft(null, { product_id_choice: "p1" });
    const out = composePrefilled(draft, {});
    expect(out.user_inputs.product_id_choice).toBe("p1");
  });
});
