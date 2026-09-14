import { describe, it, expect } from "vitest";
import { redactText, redactDeep } from "../redactBrand";
import { campaignKnowledgeRow, budgetBand } from "../campaignKnowledgeRow";

describe("redactBrand", () => {
  it("strips the brand but keeps the lesson", () => {
    expect(redactText("the Acme Labs serum hook beat the founder story", ["Acme Labs"]))
      .toBe("the [brand] serum hook beat the founder story");
  });

  it("takes the longest match first so a bare prefix does not win", () => {
    expect(redactText("Acme Labs and Acme", ["Acme", "Acme Labs"])).toBe("[brand] and [brand]");
  });

  it("is case insensitive and handles possessives, singular and plural", () => {
    expect(redactText("ACME's hook", ["Acme"])).toBe("[brand] hook");
    expect(redactText("Acme Labs' hook", ["Acme Labs"])).toBe("[brand] hook");
  });

  it("leaves text alone when there is nothing to redact", () => {
    expect(redactText("the ingredient hook won", [])).toBe("the ingredient hook won");
    expect(redactText("the ingredient hook won", ["a"])).toBe("the ingredient hook won");
  });

  it("walks nested json, values only", () => {
    expect(redactDeep({ winner_reason: "Acme won", tags: ["Acme hook"], n: 3 }, ["Acme"]))
      .toEqual({ winner_reason: "[brand] won", tags: ["[brand] hook"], n: 3 });
  });
});

describe("budgetBand", () => {
  it("bands by daily budget in cents", () => {
    expect(budgetBand(1500)).toBe("under_20");
    expect(budgetBand(5000)).toBe("50_100");
    expect(budgetBand(500000)).toBe("over_1000");
  });

  it("returns null for a missing or nonsense budget", () => {
    expect(budgetBand(0)).toBeNull();
    expect(budgetBand(null)).toBeNull();
  });
});

describe("campaignKnowledgeRow", () => {
  const plan = { id: "plan-1", campaign_id: "c1", source_industry: "skincare" };
  const settled = {
    blot_assessment: "complete",
    objective: "OUTCOME_SALES",
    daily_budget_cents: 5000,
    actual_metrics: { spend_cents: 70000, result_count: 14, cpa_cents: 5000 },
    winning_angles: ["Acme glow hook"],
  };

  it("builds a row with no user_id anywhere", () => {
    const row = campaignKnowledgeRow({ learning: settled, plan, brandTerms: ["Acme"] });
    expect(Object.keys(row)).not.toContain("user_id");
    expect(row.source_plan_id).toBe("plan-1");
    expect(row.industry).toBe("skincare");
    expect(row.daily_budget_band).toBe("50_100");
    expect(row.winning_angles).toEqual(["[brand] glow hook"]);
  });

  // The table is read by strangers, so a still-running campaign must not enter it.
  it("refuses provisional learnings", () => {
    expect(campaignKnowledgeRow({ learning: { ...settled, blot_assessment: "in_progress" }, plan }))
      .toBeNull();
  });

  it("accepts an early stop, which is settled if partial", () => {
    expect(campaignKnowledgeRow({ learning: { ...settled, blot_assessment: "complete_early_stop" }, plan }))
      .not.toBeNull();
  });

  it("returns null without a learning or a plan", () => {
    expect(campaignKnowledgeRow({ learning: null, plan })).toBeNull();
    expect(campaignKnowledgeRow({ learning: settled, plan: null })).toBeNull();
  });
});
