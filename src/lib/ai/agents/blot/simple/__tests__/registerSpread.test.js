import { describe, it, expect } from "vitest";
import { spreadRegisters, reassuranceForScene, pickRegister } from "../proposeAdScenes";
import { mergeApprovedScenes } from "@/lib/ads/creative/approvedScenes";
import { registerNamesForBusinessType } from "@/lib/ai/agents/blot/creativePhase/generation/businessTypeRegisters";

/**
 * ⚠️ THE SPREAD USED TO BE PROSE. `register`'s describe() has always said "Give each
 * ad in the set a DIFFERENT one so the set spreads", and live 2026-08-19 a three-ad
 * Blot set came back with two ads on the same register: flat violet, headline across
 * the top, bottom 40% of the square empty, no product in either.
 */
const SAAS = "saas";
const ad = (i, over = {}) => ({ ad_index: i, ...over });

describe("spreadRegisters", () => {
  it("keeps every pick when the model already spread the set", () => {
    const menu = registerNamesForBusinessType(SAAS);
    const ads = [ad(0, { register: menu[3] }), ad(1, { register: menu[5] })];
    const out = spreadRegisters(ads, SAAS);
    expect(out.get(0).name).toBe(menu[3]);
    expect(out.get(1).name).toBe(menu[5]);
  });

  it("refuses to give two ads the same shot", () => {
    const menu = registerNamesForBusinessType(SAAS);
    const ads = [ad(0, { register: menu[1] }), ad(1, { register: menu[1] }), ad(2, { register: menu[1] })];
    const out = spreadRegisters(ads, SAAS);
    expect(new Set([out.get(0).name, out.get(1).name, out.get(2).name]).size).toBe(3);
  });

  it("sends a collision to the ad's own slot, which is what the menu order is for", () => {
    const menu = registerNamesForBusinessType(SAAS);
    // Both want slot 1; ad 2's own positional slot is 2, and it is free.
    const out = spreadRegisters([ad(1, { register: menu[1] }), ad(2, { register: menu[1] })], SAAS);
    expect(out.get(1).name).toBe(menu[1]);
    expect(out.get(2).name).toBe(menu[2]);
  });

  it("spreads a set that named nothing at all", () => {
    const out = spreadRegisters([ad(0), ad(1), ad(2)], SAAS);
    expect(new Set([...out.values()].map((v) => v.name)).size).toBe(3);
  });

  it("never invents a register this business does not have", () => {
    const menu = registerNamesForBusinessType(SAAS);
    const out = spreadRegisters([ad(0, { register: "a shot nobody offers" }), ad(1)], SAAS);
    expect(menu).toContain(out.get(0).name);
    expect(menu).toContain(out.get(1).name);
  });

  it("still falls back positionally for a single ad", () => {
    expect(spreadRegisters([ad(1)], SAAS).get(1).name).toBe(pickRegister(ad(1), SAAS).name);
  });
});

/**
 * ⚠️ THIS BLOCK USED TO BE ABOUT A BUTTON, and the button was a compliance defect.
 * Meta's Nonexistent Functionality policy prohibits an ad image depicting an interactive
 * element that does not work, and Meta renders the ad's real call-to-action beneath the
 * picture anyway. The words low in the frame are now a FACT, not a control.
 */
describe("reassuranceForScene", () => {
  it("uses the line the model wrote", () => {
    expect(reassuranceForScene({ reassurance: "7-day free trial" }, "interface hero"))
      .toBe("7-day free trial");
  });

  // The claim-alone shot composes AROUND whatever sits low in the frame. Without
  // anything it is a headline and dead space, which is exactly what shipped.
  it("falls back to a live offer on the claim-alone shot, so it has somewhere to land", () => {
    expect(reassuranceForScene({}, "big type on brand colour", "30% off")).toBe("30% off");
  });

  it("invents nothing when there is no offer to fall back to", () => {
    // ⚠️ THE OLD DEFAULT WAS "Get started" — an instruction with no fact in it, drawn as
    // a pill. There is no honest default here: we cannot promise a trial nobody runs.
    expect(reassuranceForScene({}, "big type on brand colour")).toBeNull();
  });

  it("refuses an offer too long to sit as fine print", () => {
    const long = "Thirty percent off your first three months when you pay annually";
    expect(reassuranceForScene({}, "big type on brand colour", long)).toBeNull();
  });

  it("leaves every other shot free to carry nothing", () => {
    expect(reassuranceForScene({}, "interface hero")).toBeNull();
    expect(reassuranceForScene({ reassurance: "  " }, "the stand-in object")).toBeNull();
  });
});

/**
 * ⚠️ THE WHOLE POINT OF RECORDING IT IS THAT IT SURVIVES. normalizeScenes whitelists
 * keys, and `register` not being on that list is exactly why the shot type was computed,
 * used and thrown away — every campaign start from the same generic menu, no way to ever
 * ask which shots worked.
 */
describe("the register survives being stored", () => {
  const scene = (over = {}) => ({
    ad_index: 0, scene: "a shot", approved_at: "2026-08-19T00:00:00.000Z", ...over,
  });

  const store = (raw) => mergeApprovedScenes([], [raw]).merged[0];

  it("keeps the register through the whitelist", () => {
    expect(store(scene({ register: "conversation" })).register).toBe("conversation");
  });

  it("stores null rather than junk when none was set", () => {
    expect(store(scene()).register).toBeNull();
    expect(store(scene({ register: "   " })).register).toBeNull();
    expect(store(scene({ register: 42 })).register).toBeNull();
  });
});

/**
 * ⚠️ "WHY DID BLOT HIT THE FALLBACK?" was unanswerable, and that was the real problem.
 * A stored set reading `one card / big type / stand-in object` looked identical whether
 * the model chose those three or named nothing and got slots 0, 1, 2. Only the off-menu
 * path warned; an omitted pick was completely silent.
 */
describe("how the shot was arrived at", () => {
  const menu = registerNamesForBusinessType(SAAS);

  it("says so when the model actually chose", () => {
    expect(pickRegister({ ad_index: 0, register: menu[6] }, SAAS))
      .toEqual({ name: menu[6], source: "chosen" });
  });

  it("marks an unstated pick as the default it really is", () => {
    expect(pickRegister({ ad_index: 2 }, SAAS)).toEqual({ name: menu[2], source: "unstated" });
  });

  it("marks a name this business does not have", () => {
    expect(pickRegister({ ad_index: 1, register: "the person" }, SAAS))
      .toEqual({ name: menu[1], source: "off_menu" });
  });

  // A pick that lost a collision was not honoured, and reporting it as "chosen" would
  // credit the model for a spread the gate produced.
  it("marks a pick the spread gate had to move", () => {
    const out = spreadRegisters([ad(0, { register: menu[1] }), ad(1, { register: menu[1] })], SAAS);
    expect(out.get(0)).toEqual({ name: menu[1], source: "chosen" });
    expect(out.get(1).source).toBe("collided");
  });
});
