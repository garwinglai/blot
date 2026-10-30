/**
 * The owner has the last say: a card completes with what actually ran, beside what Blot said.
 */
import { describe, it, expect } from "vitest";
import { executedRecord, differsFromRecommendation, fulfillRecommendations, FULFILLS_RECOMMENDATIONS, fulfilledTypes } from "../fulfillRecommendations";

describe("executedRecord + differsFromRecommendation", () => {
  it("records a budget change and sees the owner chose 10% against Blot's 15%", () => {
    const done = executedRecord("scale", { current_budget_cents: 10000, new_budget_cents: 11000, entity_name: "Glow" });
    expect(done).toEqual({ action: "scale", entity_name: "Glow", from_cents: 10000, budget_cents: 11000 });
    expect(differsFromRecommendation({ budget_cents: 11500 }, done)).toBe(true);
    expect(differsFromRecommendation({ budget_cents: 11000 }, done)).toBe(false);
  });

  it("sees a different angle or placements, and not a pause", () => {
    expect(differsFromRecommendation({ angle: "Before-after" }, executedRecord("add_creative", { angle: "before-after" }))).toBe(false);
    expect(differsFromRecommendation({ angle: "before-after" }, executedRecord("add_creative", { angle: "price" }))).toBe(true);
    expect(differsFromRecommendation({ publisher_platforms: ["facebook"] }, executedRecord("edit_adset", { publisher_platforms: ["facebook", "instagram"] }))).toBe(true);
    expect(differsFromRecommendation({ summary: "Pause it" }, executedRecord("pause", {}))).toBe(false);
  });
});

describe("FULFILLS_RECOMMENDATIONS", () => {
  it("turning an ad back on closes the card that recommended it, as the owner's change on record", () => {
    expect(FULFILLS_RECOMMENDATIONS.resume).toContain("creative_rotation");
    expect(executedRecord("resume", { entity_name: "Glow Hero" })).toEqual({ action: "resume", entity_name: "Glow Hero" });
  });
});

describe("audience and location edits", () => {
  it("an ad-set edit closes only the card for its own kind of change", () => {
    expect(fulfilledTypes("edit_adset", { edit: "audience" })).toEqual(["audience_edit"]);
    expect(fulfilledTypes("edit_adset", { edit: "geo" })).toEqual(["geo_edit"]);
    expect(fulfilledTypes("edit_adset", { publisher_platforms: ["facebook"] })).toEqual(["placement_edit"]);
  });

  it("records Blot's audience change and sees the owner chose differently", () => {
    const done = executedRecord("edit_adset", { edit: "audience", age_min: 30, ageMin: 30, advantage_audience: false, genders_label: "women", genders: [2] });
    expect(done).toMatchObject({ edit: "audience", age_min: 30, advantage_audience: false, genders: "women" });
    expect(differsFromRecommendation({ age_min: 25 }, done)).toBe(true);
    expect(differsFromRecommendation({ age_min: 30, genders: "women", advantage_audience: false }, done)).toBe(false);
  });

  it("reads the Setup tab's form payload the same way", () => {
    const done = executedRecord("edit_adset", { edit: "audience", ageMin: 25, ageMax: 50, advantage: false, genders: [] });
    expect(done).toMatchObject({ age_min: 25, age_max: 50, advantage_audience: false, genders: "all" });
    expect(executedRecord("edit_adset", { edit: "geo", intent: { type: "countries", countries: ["US"] } }).countries).toEqual(["US"]);
  });

  it("a different set of countries differs", () => {
    expect(differsFromRecommendation({ countries: ["US"] }, executedRecord("edit_adset", { edit: "geo", countries: ["US", "CA"] }))).toBe(true);
    expect(differsFromRecommendation({ us_states: ["TX"] }, executedRecord("edit_adset", { edit: "geo", us_states: ["TX"] }))).toBe(false);
  });
});

describe("fulfillRecommendations", () => {
  function fakeSupabase(rows) {
    const updates = [];
    const q = {
      select: () => q, eq: () => q, in: () => q,
      update: (u) => { updates.push(u); return q; },
      then: (resolve) => resolve({ data: rows, error: null }),
    };
    return { updates, from: () => q };
  }

  it("completes the matching card with what ran and whether it differs", async () => {
    const supabase = fakeSupabase([{ id: "r1", proposed_value: { budget_cents: 11500 }, signal_data: { title: "Raise budget" } }]);
    await fulfillRecommendations({
      supabase, userId: "u", campaignId: "C", actionType: "scale", entityId: "C",
      params: { current_budget_cents: 10000, new_budget_cents: 11000 }, at: "T",
    });
    expect(supabase.updates[0]).toMatchObject({
      status: "executed", executed_at: "T",
      signal_data: { title: "Raise budget", executed: { action: "scale", budget_cents: 11000, differs: true, at: "T" } },
    });
  });

  it("does nothing for an action no card type matches", async () => {
    const supabase = fakeSupabase([]);
    await fulfillRecommendations({ supabase, userId: "u", campaignId: "C", actionType: "duplicate", params: {}, at: "T" });
    expect(supabase.updates).toEqual([]);
  });
});
