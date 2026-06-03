import { describe, it, expect } from "vitest";
import { nextRequiredField, missingRequiredFields } from "../stateHelpers/nextRequiredField";

const confirmedBudget = { budget_intent: { confirmed_at: "2026-06-02T00:00:00Z" } };

describe("intake required-fields — lead-gen branch (campaign_mode)", () => {
  it("product mode unchanged: no product → product_id_choice is the next gap", () => {
    expect(nextRequiredField({ user_inputs: {} })).toBe("product_id_choice");
  });

  it("lead-gen mode: never asks for product_id_choice (no product to pick)", () => {
    const draft = { user_inputs: { campaign_mode: "lead_gen", ...confirmedBudget } };
    expect(nextRequiredField(draft)).not.toBe("product_id_choice");
    expect(missingRequiredFields(draft)).not.toContain("product_id_choice");
  });

  it("lead-gen mode: lead_value is the next gap until lead economics + margin are set", () => {
    const draft = { user_inputs: { campaign_mode: "lead_gen", ...confirmedBudget } };
    expect(nextRequiredField(draft)).toBe("lead_value");

    // lead value present but margin missing → still gated
    const partial = { user_inputs: { campaign_mode: "lead_gen", lead_value_cents: 60000, ...confirmedBudget } };
    expect(nextRequiredField(partial)).toBe("lead_value");
  });

  it("lead-gen mode: intake completes once lead value + margin + budget are set", () => {
    const draft = {
      user_inputs: {
        campaign_mode: "lead_gen",
        deal_value_cents: 300000,
        close_rate_pct: 20,
        margin_override_pct: 80,
        ...confirmedBudget,
      },
    };
    expect(nextRequiredField(draft)).toBeNull();
    expect(missingRequiredFields(draft)).toEqual([]);
  });

  it("product mode never sees a lead_value gap (lead-gen branch is inert)", () => {
    expect(missingRequiredFields({ user_inputs: { product_id_choice: "p1", ...confirmedBudget } })).not.toContain("lead_value");
  });
});
