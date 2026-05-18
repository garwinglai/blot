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
    const out = advanceWorkingDraft(null, { budget_choice: "$100" });
    expect(out.user_inputs.budget_choice).toBe("$100");
    expect(out.history).toHaveLength(1);
    expect(out.history[0].fields).toEqual(["budget_choice"]);
  });

  it("merges fields into user_inputs without dropping existing fields", () => {
    const draft = advanceWorkingDraft(null, { budget_choice: "$100" });
    const out = advanceWorkingDraft(draft, { audience_choice: "broad" });
    expect(out.user_inputs.budget_choice).toBe("$100");
    expect(out.user_inputs.audience_choice).toBe("broad");
  });

  it("splits top-level keys (title) from field keys (user_inputs)", () => {
    const out = advanceWorkingDraft(null, {
      title: "Spring Sale",
      budget_choice: "$100",
    });
    expect(out.title).toBe("Spring Sale");
    expect(out.user_inputs.budget_choice).toBe("$100");
    expect(out.user_inputs.title).toBeUndefined();
  });

  it("does not mutate the input draft", () => {
    const draft = advanceWorkingDraft(null, { budget_choice: "$100" });
    const before = JSON.stringify(draft);
    advanceWorkingDraft(draft, { audience_choice: "broad" });
    expect(JSON.stringify(draft)).toBe(before);
  });

  it("caps history at 50 entries", () => {
    let draft = null;
    for (let i = 0; i < 60; i++) {
      draft = advanceWorkingDraft(draft, { budget_choice: `$${i}` });
    }
    expect(draft.history).toHaveLength(50);
  });

  it("records last_intake_card when provided", () => {
    const out = advanceWorkingDraft(null, { budget_choice: "$50" }, { lastIntakeCard: "budget_schedule" });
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
    expect(nextRequiredField(draft)).toBe("budget_choice");
    draft = advanceWorkingDraft(draft, { budget_choice: "$50" });
    expect(nextRequiredField(draft)).toBe("audience_choice");
    draft = advanceWorkingDraft(draft, { audience_choice: "broad" });
    expect(nextRequiredField(draft)).toBe("geo_choice");
    draft = advanceWorkingDraft(draft, { geo_choice: "US" });
    expect(nextRequiredField(draft)).toBe(null);
  });

  it("treats empty string / [] / {} as unset", () => {
    const draft = advanceWorkingDraft(null, {
      product_id_choice: "",
      budget_choice: [],
      audience_choice: {},
    });
    expect(nextRequiredField(draft)).toBe("product_id_choice");
  });
});

describe("isIntakeComplete + missingRequiredFields", () => {
  it("is false when any required field is missing", () => {
    expect(isIntakeComplete(null)).toBe(false);
    const draft = advanceWorkingDraft(null, { product_id_choice: "p1", budget_choice: "$50" });
    expect(isIntakeComplete(draft)).toBe(false);
    expect(missingRequiredFields(draft)).toEqual(["audience_choice", "geo_choice"]);
  });

  it("is true once all required fields are set", () => {
    const draft = advanceWorkingDraft(null, {
      product_id_choice: "p1",
      budget_choice: "$50",
      audience_choice: "broad",
      geo_choice: "US",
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
      budget_choice: "$50",
      audience_choice: "broad",
      geo_choice: "US",
    });
    expect(cardForNextField(draft)).toBe(null);
  });
});

describe("composePrefilled", () => {
  it("prefills geo from brand kit shop_country", () => {
    const out = composePrefilled(null, { brandKit: { shop_country: "US" } });
    expect(out.user_inputs.geo_choice).toEqual({ country: "US", source: "brand_kit" });
  });

  it("prefills pixel from meta integration", () => {
    const out = composePrefilled(null, {
      metaIntegration: { metadata: { pixel_id: "abc-123" } },
    });
    expect(out.user_inputs.pixel_choice).toEqual({ pixel_id: "abc-123", source: "meta_integration" });
  });

  it("does NOT prefill product_id_choice (not marked prefillable)", () => {
    const out = composePrefilled(null, {
      mentions: { products: [{ id: "p1", title: "Hoodie" }] },
    });
    expect(out?.user_inputs?.product_id_choice).toBeUndefined();
  });

  it("does not overwrite an existing user-supplied value", () => {
    const draft = advanceWorkingDraft(null, {
      geo_choice: { country: "CA", source: "user" },
    });
    const out = composePrefilled(draft, { brandKit: { shop_country: "US" } });
    expect(out.user_inputs.geo_choice.country).toBe("CA");
  });

  it("returns existing draft when no prefills apply", () => {
    const draft = advanceWorkingDraft(null, { product_id_choice: "p1" });
    const out = composePrefilled(draft, {});
    expect(out.user_inputs.product_id_choice).toBe("p1");
  });
});
