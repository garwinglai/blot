import { describe, it, expect } from "vitest";
import { advertiserFor } from "../advertiserFor";

const page = { name: "Blot AI", avatar_url: "https://cdn/page.jpg" };
const instagram = { name: "blot.dev", avatar_url: "https://cdn/ig.jpg" };

describe("advertiserFor", () => {
  it("shows the Page on Facebook", () => {
    expect(advertiserFor({ surface: "facebook", page, instagram })).toEqual(page);
  });

  // The whole point: the same ad reads differently on the two platforms, and
  // the previews used to draw the Page on both.
  it("shows the Instagram handle on Instagram", () => {
    expect(advertiserFor({ surface: "instagram", page, instagram })).toEqual({
      name: "blot.dev",
      avatar_url: "https://cdn/ig.jpg",
    });
  });

  it("shows the Page on Instagram when the owner chose the Page", () => {
    expect(advertiserFor({ surface: "instagram", page, instagram, instagramMode: "page" })).toEqual(page);
  });

  it("shows the Page on Instagram when no account is linked", () => {
    expect(advertiserFor({ surface: "instagram", page, instagram: null })).toEqual(page);
  });

  // Meta serves it under the Page either way, so the two reasons look the same.
  it("treats a linked account with no handle as no account", () => {
    expect(advertiserFor({ surface: "instagram", page, instagram: { name: null, avatar_url: "x" } })).toEqual(page);
  });

  it("borrows the Page's picture when the account has none", () => {
    const found = advertiserFor({ surface: "instagram", page, instagram: { name: "blot.dev", avatar_url: null } });
    expect(found).toEqual({ name: "blot.dev", avatar_url: "https://cdn/page.jpg" });
  });

  /**
   * ⚠️ The handle is READ, never derived. The carousel used to lowercase the
   * Page name and strip its spaces, rendering "blotai" for a real account
   * called "blot.dev".
   */
  it("never invents a handle from the Page name", () => {
    const found = advertiserFor({ surface: "instagram", page, instagram: null });
    expect(found.name).toBe("Blot AI");
    expect(found.name).not.toBe("blotai");
  });

  it("survives an empty identity rather than throwing", () => {
    expect(advertiserFor({ surface: "instagram", page: null })).toEqual({ name: null, avatar_url: null });
    expect(advertiserFor({ surface: "facebook", page: {} })).toEqual({ name: null, avatar_url: null });
  });

  // Anything that is not Instagram is Facebook's chrome — the default surface.
  it("treats an unknown surface as Facebook", () => {
    expect(advertiserFor({ surface: undefined, page, instagram })).toEqual(page);
  });
});
