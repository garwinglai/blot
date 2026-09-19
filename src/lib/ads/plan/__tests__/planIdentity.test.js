import { describe, it, expect } from "vitest";
import { buildIdentityUpdate } from "../planEditTransforms";
import { getPlanInstagramMode } from "../planAccessors";

/**
 * Identity is one Page per campaign, plus a choice of which account Instagram
 * placements post as: the account linked to that Page, or the Page itself
 * (Meta's "use Facebook Page", served by a page-backed account).
 */
describe("buildIdentityUpdate", () => {
  it("pins the Page and its name", () => {
    expect(buildIdentityUpdate({}, { pageId: "page_1", pageName: "Blot AI" })).toEqual({
      identity: { page_id: "page_1", page_name: "Blot AI", instagram: "account" },
    });
  });

  it("defaults Instagram to the linked account, which is what plans launched as before", () => {
    const { identity } = buildIdentityUpdate({}, { pageId: "page_1" });
    expect(identity.instagram).toBe("account");
  });

  it("records the choice to run Instagram as the Page", () => {
    const { identity } = buildIdentityUpdate({}, { pageId: "page_1", instagram: "page" });
    expect(identity.instagram).toBe("page");
  });

  /**
   * ⚠️ plan_data is DEEP-MERGED, so a key left off keeps its old value. Writing
   * the choice on every update is what stops a Page change carrying the previous
   * Page's pick over to an account that isn't linked to the new one.
   */
  it("always writes the Instagram key, so a Page change cannot inherit the old choice", () => {
    const previous = { identity: { page_id: "page_1", page_name: "A", instagram: "page" } };
    const { identity } = buildIdentityUpdate(previous, { pageId: "page_2", pageName: "B" });
    expect(identity).toHaveProperty("instagram", "account");
  });

  it("treats anything that is not \"page\" as the linked account", () => {
    expect(buildIdentityUpdate({}, { pageId: "p", instagram: "nonsense" }).identity.instagram).toBe("account");
    expect(buildIdentityUpdate({}, { pageId: "p", instagram: null }).identity.instagram).toBe("account");
  });

  it("clears the pin when no Page is given", () => {
    expect(buildIdentityUpdate({}, {})).toEqual({ identity: null });
    expect(buildIdentityUpdate({}, { pageId: null, instagram: "page" })).toEqual({ identity: null });
  });

  it("coerces a numeric Page id to a string, and tolerates a missing name", () => {
    expect(buildIdentityUpdate({}, { pageId: 222 }).identity).toEqual({
      page_id: "222", page_name: null, instagram: "account",
    });
  });

  it("a null pageId clears the pin, so push falls back to the account's Page", () => {
    const previous = { identity: { page_id: "111", page_name: "X" } };
    expect(buildIdentityUpdate(previous, { pageId: null }).identity).toBeNull();
  });
});

describe("getPlanInstagramMode", () => {
  it("reads the stored choice", () => {
    expect(getPlanInstagramMode({ identity: { instagram: "page" } })).toBe("page");
    expect(getPlanInstagramMode({ identity: { instagram: "account" } })).toBe("account");
  });

  // Plans written before the choice existed launched under the linked account.
  it("reads a plan with no choice as the linked account", () => {
    expect(getPlanInstagramMode({ identity: { page_id: "p" } })).toBe("account");
    expect(getPlanInstagramMode({})).toBe("account");
    expect(getPlanInstagramMode(null)).toBe("account");
  });
});
