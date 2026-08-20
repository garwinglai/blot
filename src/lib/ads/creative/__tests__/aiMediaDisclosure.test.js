import { describe, it, expect } from "vitest";
import { aiMediaDisclosure, disclosureForCreative } from "../aiMediaDisclosure";

const MADE = { id: "a", generation_prompt: "Square ad on flat near-white ground…" };
const OWN = { id: "b", generation_prompt: null };

describe("aiMediaDisclosure", () => {
  it("discloses a picture Blot rendered", () => {
    expect(aiMediaDisclosure({ assets: [MADE] })).toMatchObject({ discloses: true, certain: true });
  });

  // ⚠️ THE ONE CASE THAT STAYS UNTICKED — the owner's own photo, run as it is.
  it("leaves the owner's own photo alone", () => {
    const r = aiMediaDisclosure({ assets: [OWN] });
    expect(r).toMatchObject({ discloses: false, certain: true });
    expect(r.reason).toContain("your own picture");
  });

  it("treats an ad with one AI card as an ad with AI media", () => {
    const r = aiMediaDisclosure({ assets: [OWN, MADE, OWN] });
    expect(r.discloses).toBe(true);
    expect(r.reason).toContain("1 of this ad's 3");
  });

  // ⚠️ An AI label the ad did not need costs nothing. A missing declaration is
  // the owner's policy problem, so doubt resolves toward disclosing.
  it("discloses when it cannot tell, and says the answer is uncertain", () => {
    expect(aiMediaDisclosure({ assets: [OWN], unknownCount: 1 }))
      .toMatchObject({ discloses: true, certain: false });
    expect(aiMediaDisclosure({ assets: [] })).toMatchObject({ discloses: true, certain: false });
    expect(aiMediaDisclosure()).toMatchObject({ discloses: true, certain: false });
  });

  it("reads a whitespace-only prompt as no prompt", () => {
    expect(aiMediaDisclosure({ assets: [{ generation_prompt: "   " }] }).discloses).toBe(false);
  });
});

describe("disclosureForCreative", () => {
  const byId = { a: MADE, b: OWN };

  it("judges a single-image ad on its bound asset", () => {
    expect(disclosureForCreative({ asset_id: "a" }, byId).discloses).toBe(true);
    expect(disclosureForCreative({ asset_id: "b" }, byId).discloses).toBe(false);
  });

  it("judges a carousel on every card", () => {
    const carousel = { media_type: "carousel", cards: [{ asset_id: "b" }, { asset_id: "a" }] };
    expect(disclosureForCreative(carousel, byId).discloses).toBe(true);
    const allOwn = { media_type: "carousel", cards: [{ asset_id: "b" }, { asset_id: "b" }] };
    expect(disclosureForCreative(allOwn, byId).discloses).toBe(false);
  });

  it("is uncertain about an asset it has not loaded", () => {
    expect(disclosureForCreative({ asset_id: "missing" }, byId))
      .toMatchObject({ discloses: true, certain: false });
  });
});
