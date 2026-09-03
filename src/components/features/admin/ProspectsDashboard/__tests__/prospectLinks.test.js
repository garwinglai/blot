import { describe, it, expect } from "vitest";
import { adLibraryUrl, instagramUrl, instagramSearchUrl, hasHandle } from "../prospectLinks";

describe("adLibraryUrl", () => {
  it("addresses the exact page, not a copy search", () => {
    // q=<name> searches ad COPY and returns whoever mentions the words.
    const url = adLibraryUrl("104229891456069");
    expect(url).toContain("view_all_page_id=104229891456069");
    expect(url).toContain("search_type=page");
    expect(url).not.toContain("q=");
  });
});

describe("instagram links", () => {
  it("builds a profile url from a handle", () => {
    expect(instagramUrl("qureskincare")).toBe("https://www.instagram.com/qureskincare/");
  });

  it("falls back to a search, never a guessed profile", () => {
    const url = instagramSearchUrl("Willis Cosmetic Surgery & MedSpa");
    expect(url).toContain("/explore/search/keyword/");
    expect(url).toContain("Willis%20Cosmetic%20Surgery%20%26%20MedSpa");
  });
});

describe("hasHandle", () => {
  it('treats "" as looked-and-found-none, not as a handle', () => {
    expect(hasHandle({ instagram_handle: "" })).toBe(false);
    expect(hasHandle({ instagram_handle: null })).toBe(false);
    expect(hasHandle({ instagram_handle: "qureskincare" })).toBe(true);
  });
});
