import { describe, it, expect } from "vitest";
import { extractProductFromHtml } from "../priceScraper";

const script = (obj) =>
  `<html><head><script type="application/ld+json">${JSON.stringify(obj)}</script></head></html>`;

const PAGE = "https://shop.example.com/products/thing";

/**
 * The welcome tutorial writes whatever this returns straight into `products`,
 * and Blot sizes budgets and break-even off `price_cents`. A wrong number here
 * is not a cosmetic bug — it is a daily budget recommendation built on a
 * shipping estimate.
 */
describe("reading a product off its own page", () => {
  it("reads the plain Shopify shape", () => {
    const html = script({
      "@type": "Product",
      name: "Merino Crew",
      description: "Soft wool.",
      image: "https://cdn.example.com/a.jpg",
      offers: { "@type": "Offer", price: "89.00", priceCurrency: "USD" },
    });
    expect(extractProductFromHtml(html, PAGE)).toEqual({
      title: "Merino Crew",
      priceCents: 8900,
      imageUrl: "https://cdn.example.com/a.jpg",
      description: "Soft wool.",
      url: PAGE,
    });
  });

  /** WooCommerce writes a `@graph`; plenty of themes write a bare array. */
  it("finds the Product inside a @graph and inside an array", () => {
    const graph = script({ "@graph": [{ "@type": "WebPage" }, { "@type": "Product", name: "Graph Item" }] });
    expect(extractProductFromHtml(graph, PAGE).title).toBe("Graph Item");
    const arr = `<script type="application/ld+json">${JSON.stringify([
      { "@type": "Organization" }, { "@type": "Product", name: "Array Item" },
    ])}</script>`;
    expect(extractProductFromHtml(arr, PAGE).title).toBe("Array Item");
  });

  it("accepts an array @type, which Shopify apps emit", () => {
    const html = script({ "@type": ["Product", "Thing"], name: "Dual Typed" });
    expect(extractProductFromHtml(html, PAGE).title).toBe("Dual Typed");
  });

  /**
   * ⚠️ THE LOWEST OFFER, because a variant list runs small-to-large and the
   * "from" price is the one the ad should promise. Taking the first would make
   * the number depend on the theme's sort order.
   */
  it("takes the lowest price across offers", () => {
    const html = script({
      "@type": "Product",
      name: "Tee",
      offers: [{ price: "45.00" }, { price: "29.99" }, { price: "60" }],
    });
    expect(extractProductFromHtml(html, PAGE).priceCents).toBe(2999);
  });

  it("reads an AggregateOffer's lowPrice", () => {
    const html = script({
      "@type": "Product",
      name: "Tee",
      offers: { "@type": "AggregateOffer", lowPrice: "19.50", highPrice: "40.00" },
    });
    expect(extractProductFromHtml(html, PAGE).priceCents).toBe(1950);
  });

  it("strips currency symbols and thousands separators", () => {
    const html = script({ "@type": "Product", name: "Sofa", offers: { price: "$1,299.00" } });
    expect(extractProductFromHtml(html, PAGE).priceCents).toBe(129900);
  });

  /**
   * ⚠️ NULL, NOT ZERO, NOT A GUESS. A product with an unknown price is a field
   * the owner fills in; a product with a WRONG price is a budget recommendation
   * built on fiction. See the note in scrapeSiteProducts about not asking a
   * model to read prices.
   */
  it("returns a null price rather than inventing one", () => {
    for (const offers of [undefined, {}, { price: "0" }, { price: "free" }, []]) {
      const html = script({ "@type": "Product", name: "Thing", offers });
      expect(extractProductFromHtml(html, PAGE).priceCents).toBeNull();
    }
  });

  it("resolves a relative image against the page and refuses non-https", () => {
    const rel = script({ "@type": "Product", name: "T", image: "/img/a.jpg" });
    expect(extractProductFromHtml(rel, PAGE).imageUrl).toBe("https://shop.example.com/img/a.jpg");
    const insecure = script({ "@type": "Product", name: "T", image: "http://x.example.com/a.jpg" });
    expect(extractProductFromHtml(insecure, PAGE).imageUrl).toBeNull();
  });

  it("takes the first usable image from a list or an ImageObject", () => {
    const list = script({ "@type": "Product", name: "T", image: ["http://no.example/a.jpg", "https://yes.example/b.jpg"] });
    expect(extractProductFromHtml(list, PAGE).imageUrl).toBe("https://yes.example/b.jpg");
    const obj = script({ "@type": "Product", name: "T", image: { "@type": "ImageObject", url: "https://yes.example/c.jpg" } });
    expect(extractProductFromHtml(obj, PAGE).imageUrl).toBe("https://yes.example/c.jpg");
  });

  /** A malformed block on the page must not lose a valid one beside it. */
  it("skips unparseable JSON-LD without giving up on the page", () => {
    const html =
      '<script type="application/ld+json">{ not json }</script>' +
      script({ "@type": "Product", name: "Survivor" });
    expect(extractProductFromHtml(html, PAGE).title).toBe("Survivor");
  });

  it("returns null when there is nothing to read", () => {
    expect(extractProductFromHtml("", PAGE)).toBeNull();
    expect(extractProductFromHtml(null, PAGE)).toBeNull();
    expect(extractProductFromHtml("<html><body>no ld+json</body></html>", PAGE)).toBeNull();
    // A Product with no name is not a product we can show anyone.
    expect(extractProductFromHtml(script({ "@type": "Product", offers: { price: "10" } }), PAGE)).toBeNull();
  });
});
