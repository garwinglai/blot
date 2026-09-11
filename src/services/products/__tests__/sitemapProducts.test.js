import { describe, it, expect, vi, afterEach } from "vitest";
import { productUrlsFromSitemap } from "../sitemapProducts";

const xml = (body) => ({
  ok: true,
  headers: { get: (k) => (k === "content-type" ? "application/xml" : null) },
  text: async () => body,
});

const urlset = (...locs) =>
  `<urlset>${locs.map((l) => `<loc>${l}</loc>`).join("")}</urlset>`;
const index = (...locs) =>
  `<sitemapindex>${locs.map((l) => `<sitemap><loc>${l}</loc></sitemap>`).join("")}</sitemapindex>`;

const serve = (map) => {
  global.fetch = vi.fn(async (url) => {
    const body = map[url];
    if (body === undefined) return { ok: false, headers: { get: () => null } };
    return xml(body);
  });
};

afterEach(() => vi.restoreAllMocks());

/**
 * The free coverage path. See sitemapProducts.js.
 *
 * ⚠️ IT EXISTS FOR THE STORES NEITHER OTHER BRANCH CAN READ: custom builds,
 * BigCommerce, Magento, Squarespace, and any grid rendered client-side where the
 * markup names no product at all. Every platform worth selling on publishes a
 * sitemap because search engines require one.
 */
describe("reading products out of a sitemap", () => {
  it("keeps the product URLs and drops everything else", async () => {
    serve({
      "https://store.com/sitemap.xml": urlset(
        "https://store.com/products/a",
        "https://store.com/about",
        "https://store.com/blog/post",
        "https://store.com/products/b",
      ),
    });
    expect(await productUrlsFromSitemap("https://store.com")).toEqual([
      "https://store.com/products/a",
      "https://store.com/products/b",
    ]);
  });

  /**
   * ⚠️ ONE LEVEL OF FOLLOWING IS THE DIFFERENCE BETWEEN WORKING AND FINDING
   * NOTHING. `/sitemap.xml` is usually an INDEX rather than a list of pages, and
   * Shopify's points at `sitemap_products_1.xml` and friends.
   */
  it("follows a sitemap index to the child that has the products", async () => {
    serve({
      "https://store.com/sitemap.xml": index(
        "https://store.com/sitemap_pages_1.xml",
        "https://store.com/sitemap_products_1.xml",
      ),
      "https://store.com/sitemap_pages_1.xml": urlset("https://store.com/about"),
      "https://store.com/sitemap_products_1.xml": urlset("https://store.com/products/a"),
    });
    expect(await productUrlsFromSitemap("https://store.com"))
      .toEqual(["https://store.com/products/a"]);
  });

  /**
   * ⚠️ THE CHILDREN ARE RANKED, NOT TAKEN IN DOCUMENT ORDER. A large store
   * publishes page, blog, collection and product sitemaps, and only three are
   * read — taking the first three routinely spent the whole budget on blog posts.
   */
  it("reads the product sitemap even when it is listed last", async () => {
    serve({
      "https://store.com/sitemap.xml": index(
        "https://store.com/sitemap_blog_1.xml",
        "https://store.com/sitemap_pages_1.xml",
        "https://store.com/sitemap_authors_1.xml",
        "https://store.com/sitemap_marketing_1.xml",
        "https://store.com/sitemap_products_1.xml",
      ),
      "https://store.com/sitemap_products_1.xml": urlset("https://store.com/products/a"),
    });
    expect(await productUrlsFromSitemap("https://store.com"))
      .toEqual(["https://store.com/products/a"]);
  });

  /**
   * ⚠️ A SITE WITHOUT A SITEMAP TYPICALLY ANSWERS 200 WITH ITS OWN HTML 404 PAGE
   * rather than a 404 status, and every `<loc>` regex would then run over markup.
   */
  it("refuses a page that is not XML", async () => {
    global.fetch = vi.fn(async () => ({
      ok: true,
      headers: { get: (k) => (k === "content-type" ? "text/html" : null) },
      text: async () => "<html><loc>https://store.com/products/a</loc></html>",
    }));
    expect(await productUrlsFromSitemap("https://store.com")).toEqual([]);
  });

  /** Same site only, for the same reason link extraction checks it. */
  it("ignores products on another origin", async () => {
    serve({
      "https://store.com/sitemap.xml": urlset(
        "https://cdn.other.com/products/a",
        "https://store.com/products/b",
      ),
    });
    expect(await productUrlsFromSitemap("https://store.com"))
      .toEqual(["https://store.com/products/b"]);
  });

  it("stops at the limit it was given", async () => {
    serve({
      "https://store.com/sitemap.xml": urlset(
        ...Array.from({ length: 40 }, (_, i) => `https://store.com/products/p${i}`),
      ),
    });
    expect(await productUrlsFromSitemap("https://store.com", { limit: 4 })).toHaveLength(4);
  });

  /**
   * ⚠️ IT NEVER THROWS. No sitemap, Cloudflare in front of it, or a network that
   * is simply down are all ordinary answers, and none is a reason to fail a step
   * whose next move is a paid crawl that might still work.
   */
  it("returns nothing rather than failing", async () => {
    global.fetch = vi.fn(async () => { throw new Error("network"); });
    expect(await productUrlsFromSitemap("https://store.com")).toEqual([]);
    expect(await productUrlsFromSitemap("not a url")).toEqual([]);
  });
});
