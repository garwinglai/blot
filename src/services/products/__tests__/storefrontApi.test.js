import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchShopifyProducts, fetchWooProducts, fetchStorefrontProducts } from "../storefrontApi";

const ORIGIN = "https://shop.example.com";

/** A fetch that answers one JSON body, or a per-URL map of them. */
function stubFetch(bodyOrMap, { contentType = "application/json", ok = true, headers = {} } = {}) {
  const fn = vi.fn(async (url) => {
    const body = typeof bodyOrMap === "function" ? bodyOrMap(url) : bodyOrMap;
    if (body === undefined) return { ok: false, headers: new Map(), text: async () => "" };
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return {
      ok,
      headers: { get: (k) => ({ "content-type": contentType, ...headers })[k.toLowerCase()] ?? null },
      text: async () => text,
    };
  });
  global.fetch = fn;
  return fn;
}

afterEach(() => { vi.restoreAllMocks(); delete global.fetch; });

describe("Shopify /products.json", () => {
  const product = (over = {}) => ({
    title: "Merino Crew",
    handle: "merino-crew",
    body_html: "<p>Soft &amp; warm.</p>",
    images: [{ src: "https://cdn.shopify.com/a.jpg?v=1" }],
    variants: [{ price: "148.00" }],
    ...over,
  });

  it("maps a product to the shape the tutorial writes", async () => {
    stubFetch({ products: [product()] });
    expect(await fetchShopifyProducts(ORIGIN, 3)).toEqual([{
      title: "Merino Crew",
      priceCents: 14800,
      imageUrl: "https://cdn.shopify.com/a.jpg?v=1",
      description: "Soft & warm.",
      url: `${ORIGIN}/products/merino-crew`,
    }]);
  });

  /**
   * ⚠️ THE LOWEST VARIANT, NOT THE FIRST. Variants come back in the merchant's
   * own order, which for apparel is usually size — so "the first one" is a coin
   * flip between a $148 regular and a $98 short. Price is what Blot sizes budgets
   * and break-even against, so the wrong pick comes back out as a wrong daily
   * budget.
   */
  it("takes the lowest variant price", async () => {
    stubFetch({ products: [product({ variants: [{ price: "148.00" }, { price: "98.00" }, { price: "168.00" }] })] });
    expect((await fetchShopifyProducts(ORIGIN, 3))[0].priceCents).toBe(9800);
  });

  it("returns a null price rather than inventing one", async () => {
    for (const variants of [[], [{ price: "0" }], [{ price: null }], [{}]]) {
      stubFetch({ products: [product({ variants })] });
      expect((await fetchShopifyProducts(ORIGIN, 3))[0].priceCents).toBeNull();
    }
  });

  it("strips the body HTML and survives a product with no image", async () => {
    stubFetch({ products: [product({ images: [], body_html: "<div><b>Hi</b>  there</div>" })] });
    const [p] = await fetchShopifyProducts(ORIGIN, 3);
    expect(p.imageUrl).toBeNull();
    expect(p.description).toBe("Hi there");
  });

  it("honours the limit and drops nameless rows", async () => {
    stubFetch({ products: [product(), product({ title: "" }), product(), product()] });
    expect(await fetchShopifyProducts(ORIGIN, 2)).toHaveLength(2);
  });

  /**
   * ⚠️ A STORE WITHOUT THE ENDPOINT ANSWERS 200 WITH ITS OWN HTML 404 PAGE rather
   * than a 404 status, so the status alone cannot be trusted. Without the
   * content-type check this parses 300KB of markup to learn nothing.
   */
  it("refuses a soft-404 that answers 200 with HTML", async () => {
    stubFetch("<!doctype html><html>not found</html>", { contentType: "text/html" });
    expect(await fetchShopifyProducts(ORIGIN, 3)).toEqual([]);
  });

  it("refuses an oversized body", async () => {
    stubFetch({ products: [product()] }, { headers: { "content-length": "99999999" } });
    expect(await fetchShopifyProducts(ORIGIN, 3)).toEqual([]);
  });

  it("never throws on a dead host", async () => {
    global.fetch = vi.fn(async () => { throw new Error("ENOTFOUND"); });
    expect(await fetchShopifyProducts(ORIGIN, 3)).toEqual([]);
  });
});

describe("WooCommerce Store API", () => {
  /**
   * ⚠️ `prices.price` IS ALREADY IN MINOR UNITS. Woo returns "4900" with
   * `currency_minor_unit: 2`, meaning $49.00. Multiplying by 100 the way the
   * Shopify branch has to would file a $49 product at $4,900, and price is what
   * the budget maths runs on. Verified against woocommerce.com's own store.
   */
  it("divides by the minor unit instead of multiplying", async () => {
    stubFetch([{ name: "App", permalink: "https://x.test/p/app", prices: { price: "4900", currency_minor_unit: 2 } }]);
    expect((await fetchWooProducts(ORIGIN, 3))[0].priceCents).toBe(4900);
  });

  /** A zero-decimal currency reports minor_unit 0, so "4900" is ¥4900. */
  it("handles a zero-decimal currency", async () => {
    stubFetch([{ name: "App", prices: { price: "4900", currency_minor_unit: 0 } }]);
    expect((await fetchWooProducts(ORIGIN, 3))[0].priceCents).toBe(490000);
  });

  it("defaults to two decimals when the store omits the unit", async () => {
    stubFetch([{ name: "App", prices: { price: "1250" } }]);
    expect((await fetchWooProducts(ORIGIN, 3))[0].priceCents).toBe(1250);
  });

  it("falls back to the origin when there is no permalink", async () => {
    stubFetch([{ name: "App", prices: { price: "100", currency_minor_unit: 2 } }]);
    expect((await fetchWooProducts(ORIGIN, 3))[0].url).toBe(ORIGIN);
  });

  it("returns nothing for a non-array body", async () => {
    stubFetch({ code: "rest_no_route" });
    expect(await fetchWooProducts(ORIGIN, 3)).toEqual([]);
  });
});

describe("trying the platforms in order", () => {
  it("stops at Shopify and never asks WooCommerce", async () => {
    const fn = stubFetch((url) =>
      url.includes("products.json")
        ? { products: [{ title: "T", handle: "t", variants: [{ price: "10.00" }] }] }
        : undefined,
    );
    expect(await fetchStorefrontProducts(ORIGIN, 3)).toHaveLength(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("falls through to WooCommerce when Shopify has nothing", async () => {
    stubFetch((url) =>
      url.includes("products.json")
        ? { products: [] }
        : [{ name: "W", permalink: "https://x.test/w", prices: { price: "500", currency_minor_unit: 2 } }],
    );
    const out = await fetchStorefrontProducts(ORIGIN, 3);
    expect(out).toHaveLength(1);
    expect(out[0].title).toBe("W");
  });

  /**
   * ⚠️ EMPTY IS THE SIGNAL TO GO AND CRAWL, so it must never be an exception.
   * scrapeSiteProducts branches on the length, and a throw here would take the
   * whole step down for every site that is on neither platform.
   */
  it("returns empty for a site on neither platform", async () => {
    stubFetch(undefined);
    expect(await fetchStorefrontProducts(ORIGIN, 3)).toEqual([]);
  });
});
