import { describe, it, expect } from "vitest";
import { computeSupersededRedraftIds } from "../computeSupersededRedrafts";

const card = (id, adIndex, status = "pending", planId = "plan-1") => ({
  id,
  role: "assistant",
  metadata: {
    pending_action: {
      action: "propose_ad_regeneration",
      payload: { plan_id: planId, ad_index: adIndex, changes: [] },
    },
    ...(status ? { pending_action_status: status } : {}),
  },
});

describe("computeSupersededRedraftIds", () => {
  it("keeps only the newest pending card for an ad live", () => {
    const superseded = computeSupersededRedraftIds([card("m1", 0), card("m2", 0), card("m3", 0)]);
    expect([...superseded]).toEqual(["m1", "m2"]);
  });

  it("scopes per ad, so two ads can both hold a live card", () => {
    expect(computeSupersededRedraftIds([card("m1", 0), card("m2", 1)]).size).toBe(0);
  });

  it("scopes per plan", () => {
    const msgs = [card("m1", 0, "pending", "plan-1"), card("m2", 0, "pending", "plan-2")];
    expect(computeSupersededRedraftIds(msgs).size).toBe(0);
  });

  it("ignores cards the user already resolved", () => {
    // An applied card renders its own final state; it shouldn't be the thing a
    // later card supersedes, and it shouldn't supersede anything either.
    const superseded = computeSupersededRedraftIds([card("m1", 0, "applied"), card("m2", 0)]);
    expect(superseded.size).toBe(0);
  });

  it("ignores other kinds of message", () => {
    const msgs = [
      { id: "u1", role: "user" },
      { id: "a1", role: "assistant", metadata: {} },
      { id: "a2", role: "assistant", metadata: { pending_action: { action: "update_plan", payload: {} } } },
      card("m1", 0),
    ];
    expect(computeSupersededRedraftIds(msgs).size).toBe(0);
  });
});
