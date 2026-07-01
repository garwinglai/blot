import { describe, it, expect } from "vitest";
import { computeSupersededUseCreativeIds } from "../computeSuperseded";

const entry = (id, adIndex, { saved = false, plan = "P" } = {}) => ({
  id,
  url: `https://x/${id}.png`,
  saved_to_asset_id: saved ? "asset-1" : null,
  creative_context: { plan_id: plan, ad_index: adIndex },
});

const msg = (...entries) => ({ metadata: { generated_images: entries } });

describe("computeSupersededUseCreativeIds", () => {
  it("supersedes earlier cards for the same ad box, keeping the latest active", () => {
    const messages = [msg(entry("a", 2)), msg(entry("b", 2))];
    const out = computeSupersededUseCreativeIds(messages);
    expect(out.has("a")).toBe(true); // older card → disabled
    expect(out.has("b")).toBe(false); // newest card → still usable
  });

  it("supersedes all but the last when several target one box", () => {
    const out = computeSupersededUseCreativeIds([
      msg(entry("a", 0), entry("b", 0)),
      msg(entry("c", 0)),
    ]);
    expect([...out].sort()).toEqual(["a", "b"]);
    expect(out.has("c")).toBe(false);
  });

  it("keeps different ad boxes independent", () => {
    const out = computeSupersededUseCreativeIds([msg(entry("a", 0), entry("b", 1))]);
    expect(out.size).toBe(0);
  });

  it("ignores saved/used entries (they have no Use-creative button)", () => {
    // a is already used for Ad 1; b is a fresh edit for Ad 1 → b stays active.
    const out = computeSupersededUseCreativeIds([
      msg(entry("a", 1, { saved: true })),
      msg(entry("b", 1)),
    ]);
    expect(out.size).toBe(0);
  });

  it("ignores entries without a concrete ad_index", () => {
    const out = computeSupersededUseCreativeIds([
      msg(entry("a", null)),
      msg(entry("b", null)),
    ]);
    expect(out.size).toBe(0);
  });

  it("does not collide across plans", () => {
    const out = computeSupersededUseCreativeIds([
      msg(entry("a", 0, { plan: "P1" })),
      msg(entry("b", 0, { plan: "P2" })),
    ]);
    expect(out.size).toBe(0);
  });
});
