import { describe, it, expect } from "vitest";
import { extractProductLinks, isProductPath } from "../priceScraper";

const href = (...paths) =>
  paths.map((p) => `<a href="${p}">x</a>`).join("");

/**
 * Which URLs on a page are one product.
 *
 * ⚠️ A FALSE POSITIVE HERE COSTS ONE PAGE READ AND PRODUCES NOTHING, because the
 * caller still has to find Product structured data on the page before it keeps
 * anything. A false NEGATIVE costs the whole catalogue and shows the owner an
 * empty Products panel. That asymmetry is why these shapes are generous.
 */
describe("recognising a product URL", () => {
  /**
   * ⚠️ THE BUG THIS EXISTS FOR. Anything containing `collections` was discarded,
   * meaning to skip category pages — but Shopify links products from a collection
   * grid as `/collections/<name>/products/<handle>`, so the `/collections/all`
   * fallback threw away every link it found. That fallback exists for Shopify.
   */
  it("keeps a Shopify product nested under a collection", () => {
    expect(isProductPath("/collections/all/products/blue-widget")).toBe(true);
    expect(isProductPath("/collections/summer/products/hat")).toBe(true);
  });

  it("still rejects the collection page itself", () => {
    expect(isProductPath("/collections/all")).toBe(false);
    expect(isProductPath("/collections/summer")).toBe(false);
  });

  it("covers the two platforms the storefront endpoints cover", () => {
    expect(isProductPath("/products/blue-widget")).toBe(true);
    expect(isProductPath("/product/blue-widget")).toBe(true);
  });

  /**
   * ⚠️ THE LONG TAIL IS WHERE THE MISSES WERE. Only `/product(s)/` was
   * recognised, so a custom build or any platform the storefront endpoints do not
   * cover was invisible with its catalogue right there in the markup.
   */
  it("covers the shapes custom builds use", () => {
    for (const path of ["/p/blue-widget", "/item/blue-widget", "/shop/blue-widget", "/store/blue-widget"]) {
      expect(isProductPath(path), path).toBe(true);
    }
  });

  /**
   * ⚠️ `/shop` IS A PRODUCT SEGMENT AND A CATALOGUE PAGE DEPENDING ONLY ON WHAT
   * FOLLOWS IT. Telling them apart by the handle rather than the prefix is the
   * whole of the difference, and getting it wrong fills Products with grids.
   */
  it("rejects the listing pages that share those shapes", () => {
    for (const path of ["/shop/all", "/shop", "/products", "/store/new", "/shop/2"]) {
      expect(isProductPath(path), path).toBe(false);
    }
  });

  it("needs a handle, not a bare segment", () => {
    expect(isProductPath("/products/")).toBe(false);
    expect(isProductPath("/")).toBe(false);
  });
});

describe("pulling product links off a page", () => {
  const base = "https://store.com";

  it("resolves relative and absolute links to the same set", () => {
    const html = href("/products/a", "https://store.com/products/a", "/products/b");
    expect(extractProductLinks(html, base).sort()).toEqual([
      "https://store.com/products/a",
      "https://store.com/products/b",
    ]);
  });

  /**
   * ⚠️ SAME SITE ONLY. A storefront links out to marketplaces, and an Amazon
   * listing is not the owner's product page — reading one would put somebody
   * else's title and price into their catalogue.
   */
  it("ignores products on other people's sites", () => {
    const html = href("/products/mine", "https://amazon.com/products/theirs");
    expect(extractProductLinks(html, base)).toEqual(["https://store.com/products/mine"]);
  });

  it("drops the query string so one product is one link", () => {
    const html = href("/products/a?variant=1", "/products/a?variant=2");
    expect(extractProductLinks(html, base)).toEqual(["https://store.com/products/a"]);
  });

  it("says nothing about a page it was not given", () => {
    expect(extractProductLinks(null, base)).toEqual([]);
    expect(extractProductLinks("", base)).toEqual([]);
  });
});
