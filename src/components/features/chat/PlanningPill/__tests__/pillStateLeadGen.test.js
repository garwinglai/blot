import { describe, it, expect } from "vitest";
import { buildPillFields, computePillState } from "../pillState";

describe("PlanningPill — lead-gen field set", () => {
  const leadGenInputs = { campaign_mode: "lead_gen" };

  it("swaps the two product rows for a single Lead value row", () => {
    const keys = buildPillFields(null, leadGenInputs).map((f) => f.key);
    expect(keys).toEqual(["lead_value", "budget_intent"]);
  });

  it("product mode unchanged when no campaign_mode (Product + economics + Budget)", () => {
    const keys = buildPillFields(null, {}).map((f) => f.key);
    expect(keys).toEqual(["product_id_choice", "product_pricing", "budget_intent"]);
  });

  it("lead_value row fills only when lead value AND margin are set", () => {
    const incomplete = computePillState({ user_inputs: { campaign_mode: "lead_gen", lead_value_cents: 60000 } });
    expect(incomplete.fields.find((f) => f.key === "lead_value").filled).toBe(false); // margin missing
    const complete = computePillState({ user_inputs: { campaign_mode: "lead_gen", lead_value_cents: 60000, margin_override_pct: 80 } });
    expect(complete.fields.find((f) => f.key === "lead_value").filled).toBe(true);
  });

  it("inserts sub-niche after lead_value for regulated lead-gen industries", () => {
    const keys = buildPillFields("Legal Services", leadGenInputs).map((f) => f.key);
    expect(keys).toEqual(["lead_value", "sub_niche_choice", "budget_intent"]);
  });
});
