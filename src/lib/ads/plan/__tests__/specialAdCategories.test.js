import { describe, it, expect } from "vitest";
import { buildSpecialAdCategoriesUpdate } from "../planEditTransforms";

/**
 * A special ad category is a legal declaration, so "nobody said" and "the owner
 * said none" must be tellable apart. These pin that difference.
 */
describe("buildSpecialAdCategoriesUpdate", () => {
  it("records the declaration alongside the list", () => {
    const out = buildSpecialAdCategoriesUpdate({ campaigns: [{ objective: "OUTCOME_SALES" }] }, ["HOUSING"]);
    expect(out.campaigns[0].special_ad_categories).toEqual(["HOUSING"]);
    expect(out.campaigns[0].special_ad_categories_declared).toBe(true);
    expect(out.campaigns[0].objective).toBe("OUTCOME_SALES");
  });

  // ⚠️ The whole point of the flag: an owner choosing "none" must be storable,
  // and is NOT the same as a plan that simply has no categories on it.
  it("stores an explicit none as an empty list that is still a declaration", () => {
    const out = buildSpecialAdCategoriesUpdate({ campaigns: [{}] }, []);
    expect(out.campaigns[0].special_ad_categories).toEqual([]);
    expect(out.campaigns[0].special_ad_categories_declared).toBe(true);
  });

  it("leaves sibling campaigns untouched in a split plan", () => {
    const out = buildSpecialAdCategoriesUpdate({ campaigns: [{ purpose: "test" }, { purpose: "scale" }] }, ["CREDIT"]);
    expect(out.campaigns[1]).toEqual({ purpose: "scale" });
  });

  it("works on a plan that has no campaigns array yet", () => {
    const out = buildSpecialAdCategoriesUpdate({}, ["EMPLOYMENT"]);
    expect(out.campaigns[0].special_ad_categories).toEqual(["EMPLOYMENT"]);
  });
});
