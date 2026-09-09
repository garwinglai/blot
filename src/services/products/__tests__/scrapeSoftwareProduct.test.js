/**
 * A software business has one product, and until this existed it had none.
 *
 * ⚠️ THE ROOT OF BAD SAAS ADS. scrapeSiteProducts asks a storefront API for a
 * catalogue and then crawls for /product/ links; a SaaS answers neither, so the
 * tutorial scan wrote no product row, no assets.product_id, and nothing real was
 * ever attached to the business. Every interface in every SaaS ad was therefore
 * invented, because there was nothing to invent from.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const scrapePage = vi.fn();
const classifyImages = vi.fn();

vi.mock("@/services/scraping/firecrawl", () => ({
  scrapePage: (...a) => scrapePage(...a),
}));
vi.mock("@/lib/ai/agents/brand/imageClassification", () => ({
  classifyImages: (...a) => classifyImages(...a),
}));

const { scrapeSoftwareProduct } = await import("../scrapeSoftwareProduct");

const CTX = { businessName: "Blot", industry: "SaaS", description: "AI media buyer" };

beforeEach(() => {
  scrapePage.mockReset();
  classifyImages.mockReset();
  scrapePage.mockResolvedValue({
    images: ["https://x.com/hero.png", "https://x.com/dashboard.png"],
    metadata: {},
  });
  classifyImages.mockResolvedValue({
    images: [
      { url: "https://x.com/hero.png", category: "hero", relevance: 9 },
      { url: "https://x.com/dashboard.png", category: "screenshot", relevance: 8 },
    ],
  });
});

describe("the one product a software business has", () => {
  it("returns a row named after the business", async () => {
    const p = await scrapeSoftwareProduct("https://blot.dev", CTX);
    expect(p.title).toBe("Blot");
    expect(p.url).toBe("https://blot.dev");
  });

  it("attaches the interface shot, which is the reason the function runs", async () => {
    // The screenshot wins over the higher-relevance hero: relevance ranks within a
    // category, and the product shot is the category we came for.
    const p = await scrapeSoftwareProduct("https://blot.dev", CTX);
    expect(p.imageUrl).toBe("https://x.com/dashboard.png");
  });

  it("passes the business through so the classifier knows a screen is a product", async () => {
    await scrapeSoftwareProduct("https://blot.dev", CTX);
    const [, context] = classifyImages.mock.calls[0];
    expect(context.industry).toBe("SaaS");
    expect(context.description).toBe("AI media buyer");
  });

  it("never guesses a price", async () => {
    // A pricing page carries a monthly figure, an annual figure and a strikethrough.
    // Guessing which is the price puts a fabricated number under every break-even.
    const p = await scrapeSoftwareProduct("https://blot.dev", CTX);
    expect(p.priceCents).toBeNull();
  });

  it("stops after one page when the homepage had the interface", async () => {
    await scrapeSoftwareProduct("https://blot.dev", CTX);
    expect(scrapePage).toHaveBeenCalledTimes(1);
  });
});

describe("the second page, spent only when the homepage showed no interface", () => {
  it("finds the screenshot on /product", async () => {
    // ⚠️ MEASURED 2026-09-09: a real software site whose homepage carried only example
    // work it had made for OTHER businesses classified to nothing at all, and a one-page
    // read left it with the bare row this file exists to prevent.
    scrapePage
      .mockResolvedValueOnce({ images: ["https://x.com/hero.png"], metadata: {} })
      .mockResolvedValueOnce({ images: ["https://x.com/app.png"], metadata: {} });
    classifyImages
      .mockResolvedValueOnce({ images: [{ url: "https://x.com/hero.png", category: "hero", relevance: 9 }] })
      .mockResolvedValueOnce({ images: [{ url: "https://x.com/app.png", category: "screenshot", relevance: 9 }] });

    const p = await scrapeSoftwareProduct("https://acme.io", CTX);
    expect(p.imageUrl).toBe("https://x.com/app.png");
    expect(scrapePage.mock.calls[1][0]).toBe("https://acme.io/product");
  });

  it("walks past a path that 404s", async () => {
    scrapePage
      .mockResolvedValueOnce({ images: ["https://x.com/hero.png"], metadata: {} })
      .mockRejectedValueOnce(new Error("404"))
      .mockResolvedValueOnce({ images: ["https://x.com/app.png"], metadata: {} });
    classifyImages
      .mockResolvedValueOnce({ images: [{ url: "https://x.com/hero.png", category: "hero", relevance: 9 }] })
      .mockResolvedValueOnce({ images: [{ url: "https://x.com/app.png", category: "screenshot", relevance: 9 }] });

    const p = await scrapeSoftwareProduct("https://acme.io", CTX);
    expect(p.imageUrl).toBe("https://x.com/app.png");
    expect(scrapePage.mock.calls[2][0]).toBe("https://acme.io/features");
  });

  it("spends exactly one extra page, not three", async () => {
    // A page that answered and still showed no interface ends the search. Working down
    // the whole list would put this branch's page charge near the catalogue branch's.
    scrapePage.mockResolvedValue({ images: ["https://x.com/hero.png"], metadata: {} });
    classifyImages.mockResolvedValue({
      images: [{ url: "https://x.com/hero.png", category: "hero", relevance: 9 }],
    });
    await scrapeSoftwareProduct("https://acme.io", CTX);
    expect(scrapePage).toHaveBeenCalledTimes(2);
  });

  it("stops on the work the product made, not just on an interface", async () => {
    // ⚠️ MEASURED 2026-09-09. A real software site's homepage carried forty pictures of
    // ads the product had generated for other businesses and no interface anywhere. For a
    // product whose proof IS its output, that gallery is the product shot — so finding one
    // ends the search and no second page is spent.
    scrapePage.mockResolvedValue({ images: ["https://x.com/sample-ad.png"], metadata: {} });
    classifyImages.mockResolvedValue({
      images: [{ url: "https://x.com/sample-ad.png", category: "product", relevance: 9 }],
    });
    const p = await scrapeSoftwareProduct("https://acme.io", CTX);
    expect(p.imageUrl).toBe("https://x.com/sample-ad.png");
    expect(scrapePage).toHaveBeenCalledTimes(1);
  });

  it("prefers the interface when both are on the page", async () => {
    scrapePage.mockResolvedValue({ images: ["a", "b"], metadata: {} });
    classifyImages.mockResolvedValue({
      images: [
        { url: "https://x.com/sample-ad.png", category: "product", relevance: 9 },
        { url: "https://x.com/dashboard.png", category: "screenshot", relevance: 7 },
      ],
    });
    const p = await scrapeSoftwareProduct("https://acme.io", CTX);
    expect(p.imageUrl).toBe("https://x.com/dashboard.png");
  });

  it("settles for the homepage hero when no page had an interface", async () => {
    scrapePage.mockResolvedValue({ images: ["https://x.com/hero.png"], metadata: {} });
    classifyImages.mockResolvedValue({
      images: [{ url: "https://x.com/hero.png", category: "hero", relevance: 9 }],
    });
    const p = await scrapeSoftwareProduct("https://acme.io", CTX);
    expect(p.imageUrl).toBe("https://x.com/hero.png");
  });

});

describe("what it does when the site will not cooperate", () => {
  it("keeps the row when the vision call fails", async () => {
    // A product with no picture is still a product and the owner can drop one on
    // it. Losing the row over a failed classification is the worse trade.
    classifyImages.mockRejectedValue(new Error("vision down"));
    const p = await scrapeSoftwareProduct("https://blot.dev", CTX);
    expect(p.title).toBe("Blot");
    expect(p.imageUrl).toBeNull();
  });

  it("returns nothing when the page cannot be read", async () => {
    scrapePage.mockRejectedValue(new Error("403"));
    expect(await scrapeSoftwareProduct("https://blot.dev", CTX)).toBeNull();
  });

  it("refuses to write a nameless row", async () => {
    // A blank line in the Products panel is worse than an empty panel: the owner
    // cannot act on it and the campaign builder would carry it anyway.
    scrapePage.mockResolvedValue({ images: [], metadata: {} });
    expect(await scrapeSoftwareProduct("https://blot.dev", {})).toBeNull();
  });

  it("falls back to the page title when the profile has no business name", async () => {
    scrapePage.mockResolvedValue({ images: [], metadata: { title: "Acme Analytics" } });
    const p = await scrapeSoftwareProduct("https://acme.io", { industry: "SaaS" });
    expect(p.title).toBe("Acme Analytics");
  });

  it("never spends a vision call on a page with no images", async () => {
    scrapePage.mockResolvedValue({ images: [], metadata: {} });
    const p = await scrapeSoftwareProduct("https://blot.dev", CTX);
    expect(classifyImages).not.toHaveBeenCalled();
    expect(p.imageUrl).toBeNull();
  });
});
