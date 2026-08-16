import { describe, it, expect } from "vitest";
import {
  resolvePeopleSource,
  canDepictPerson,
  needsPeopleQuestion,
  PEOPLE_CATEGORY,
  SYNTHETIC_PEOPLE_KEY,
} from "../resolvePeopleSource";

const owner = { id: "a1", asset_category: PEOPLE_CATEGORY };
const productShot = { id: "a2", asset_category: "product" };
const logoOfAPerson = { id: "a3", asset_category: PEOPLE_CATEGORY, is_logo: true };

describe("resolvePeopleSource", () => {
  it("prefers the advertiser's own photo over everything else", () => {
    const s = resolvePeopleSource({
      assets: [productShot, owner],
      adGuidance: { [SYNTHETIC_PEOPLE_KEY]: true },
    });
    expect(s).toEqual({ mode: "photo", asset: owner, reason: "advertiser_photo" });
  });

  it("generates when they have agreed and have no photo", () => {
    const s = resolvePeopleSource({ assets: [productShot], adGuidance: { [SYNTHETIC_PEOPLE_KEY]: true } });
    expect(s.mode).toBe("generated");
    expect(s.asset).toBeNull();
  });

  it("asks when nobody has ever been asked", () => {
    expect(resolvePeopleSource({ assets: [productShot] }).reason).toBe("never_asked");
    expect(resolvePeopleSource({}).reason).toBe("never_asked");
  });

  // ⚠️ The distinction the whole design turns on: "no" and "not yet" both mean no
  // person in this shot, but only one of them is still a question.
  it("does not re-ask someone who declined", () => {
    const s = resolvePeopleSource({ assets: [], adGuidance: { [SYNTHETIC_PEOPLE_KEY]: false } });
    expect(s.mode).toBe("ask");
    expect(s.reason).toBe("declined");
    expect(needsPeopleQuestion(s)).toBe(false);
  });

  it("ignores a logo even when it is tagged people", () => {
    const s = resolvePeopleSource({ assets: [logoOfAPerson] });
    expect(s.mode).toBe("ask");
  });

  it("survives junk in the asset list", () => {
    expect(resolvePeopleSource({ assets: [null, undefined, {}] }).mode).toBe("ask");
    expect(resolvePeopleSource({ assets: "not an array" }).mode).toBe("ask");
  });
});

describe("canDepictPerson", () => {
  it("allows a real photo and a consented generation, and nothing else", () => {
    expect(canDepictPerson({ mode: "photo" })).toBe(true);
    expect(canDepictPerson({ mode: "generated" })).toBe(true);
    expect(canDepictPerson({ mode: "ask" })).toBe(false);
    expect(canDepictPerson(null)).toBe(false);
  });

  /**
   * The live case this was built from: an event-design studio with 11 assets,
   * none of them a person, never asked. The register that drew a fictional owner
   * must not be reachable for this account until they answer.
   */
  it("blocks the shot that invented a founder for Lolliday", () => {
    const lolliday = resolvePeopleSource({
      assets: Array.from({ length: 11 }, (_, i) => ({ id: `x${i}`, asset_category: i < 5 ? "lifestyle" : null })),
    });
    expect(canDepictPerson(lolliday)).toBe(false);
    expect(needsPeopleQuestion(lolliday)).toBe(true);
  });
});
