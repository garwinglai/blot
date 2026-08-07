import { describe, it, expect } from "vitest";
import { computeSupersededRedraftIds, computeRedraftSupersession } from "../computeSupersededRedrafts";

const card = (id, adIndex, status = "pending", planId = "plan-1", changes = []) => ({
  id,
  role: "assistant",
  metadata: {
    pending_action: {
      action: "propose_ad_regeneration",
      payload: { plan_id: planId, ad_index: adIndex, changes },
    },
    ...(status ? { pending_action_status: status } : {}),
  },
});

const media = { kind: "media", label: "Ad image", asset_id: "a1" };
const headline = { kind: "copy", field: "headline", current: "old", proposed: "new" };
const description = { kind: "copy", field: "description", current: "old d", proposed: "new d" };
const withRows = (id, rows) => card(id, 0, "pending", "plan-1", rows);
const inheritedFor = (msgs, id) => computeRedraftSupersession(msgs).inherited.get(id) || [];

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

/**
 * Asking for a new image AND new copy, then redrawing just the image off the
 * card before approving, used to take the copy with it. Those proposals were
 * generated, paid for, and never rejected — collapsing them put them out of
 * reach with no way to get them back short of asking again.
 */
describe("what a superseding card carries forward", () => {
  it("keeps the copy the user hasn't approved when the new card is image-only", () => {
    const msgs = [withRows("m1", [media, headline, description]), withRows("m2", [media])];
    expect(inheritedFor(msgs, "m2").map((c) => c.field)).toEqual(["headline", "description"]);
  });

  it("does not carry a part the new card covers itself", () => {
    // The newer headline is the live one. Two headline rows would make the user
    // choose between drafts they can't tell apart.
    const msgs = [withRows("m1", [headline]), withRows("m2", [media, headline])];
    expect(inheritedFor(msgs, "m2")).toEqual([]);
  });

  it("carries the proposal itself, not just the fact of it", () => {
    const msgs = [withRows("m1", [headline]), withRows("m2", [media])];
    expect(inheritedFor(msgs, "m2")[0]).toEqual(headline);
  });

  it("drops rows with nothing to apply", () => {
    const dead = { kind: "copy", field: "cta", unchanged: true, reason: "same_as_current" };
    const msgs = [withRows("m1", [headline, dead]), withRows("m2", [media])];
    expect(inheritedFor(msgs, "m2").map((c) => c.field)).toEqual(["headline"]);
  });

  it("follows the whole chain, not just the card before it", () => {
    // Redraw the image twice in a row and the headline has to survive both.
    const msgs = [
      withRows("m1", [media, headline]),
      withRows("m2", [media]),
      withRows("m3", [media]),
    ];
    expect(inheritedFor(msgs, "m3").map((c) => c.field)).toEqual(["headline"]);
  });

  it("carries nothing across ads", () => {
    const msgs = [card("m1", 0, "pending", "plan-1", [headline]), card("m2", 1, "pending", "plan-1", [media])];
    expect(inheritedFor(msgs, "m2")).toEqual([]);
  });

  it("carries nothing out of a card the user already resolved", () => {
    // Approved or dismissed is a decision. Reviving its rows would re-ask a
    // question the user answered.
    const msgs = [card("m1", 0, "applied", "plan-1", [headline]), withRows("m2", [media])];
    expect(inheritedFor(msgs, "m2")).toEqual([]);
  });

  it("says nothing to carry when the first card is still the only one", () => {
    expect(computeRedraftSupersession([withRows("m1", [media, headline])]).inherited.size).toBe(0);
  });
});
