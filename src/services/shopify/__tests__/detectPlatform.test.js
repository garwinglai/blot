import { describe, it, expect, vi, afterEach } from "vitest";
import { detectShopifyFromUrl } from "../detectPlatform";

/**
 * ⚠️ THE DISTINCTION UNDER TEST IS "WE READ IT AND FOUND NOTHING" VERSUS "WE
 * COULD NOT READ IT". Only the first entitles the UI to say a site is not a
 * Shopify store. Collapsing them told the owner of a real Shopify store, behind
 * ordinary bot protection, that their store did not exist.
 */

const body = (html) => ({
  getReader: () => {
    let sent = false;
    return {
      read: async () =>
        sent ? { done: true } : ((sent = true), { done: false, value: new TextEncoder().encode(html) }),
      cancel: () => {},
    };
  },
});

const reply = ({ status = 200, type = "text/html", html = "" }) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: {
    get: (k) => (k.toLowerCase() === "content-type" ? type : null),
    has: () => false,
  },
  body: body(html),
});

afterEach(() => vi.unstubAllGlobals());

describe("detectShopifyFromUrl", () => {
  it("short-circuits a myshopify address without fetching", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(await detectShopifyFromUrl("blot-shop-2.myshopify.com")).toMatchObject({
      platform: "shopify",
      shopDomain: "blot-shop-2.myshopify.com",
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("resolves the store domain out of the page", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({
      html: `<script>Shopify.shop = "7fe222-36.myshopify.com";</script><link href="//cdn.shopify.com/x">`,
    })));
    expect(await detectShopifyFromUrl("https://www.nomohaus.com")).toMatchObject({
      platform: "shopify",
      shopDomain: "7fe222-36.myshopify.com",
      error: null,
    });
  });

  /**
   * ⚠️ THE REGRESSION. A bot-protection challenge is a 403 carrying ordinary
   * HTML with no Shopify markers, which is indistinguishable from a plain
   * non-Shopify page unless the status is read. It was not being read.
   */
  it("reports a refused fetch as unreadable, not as an absent store", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({
      status: 403,
      html: "<html><body>Checking your browser</body></html>",
    })));
    const result = await detectShopifyFromUrl("https://www.nomohaus.com");
    expect(result.platform).toBeNull();
    expect(result.error).toContain("403");
  });

  it("reports a non-page response as unreadable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ type: "application/json", html: "{}" })));
    expect((await detectShopifyFromUrl("https://api.example.com")).error).toBeTruthy();
  });

  /** The one case that IS a verdict: read it, found no Shopify anywhere. */
  it("reports a readable non-Shopify page as a clean negative", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ html: "<html><body>A blog</body></html>" })));
    expect(await detectShopifyFromUrl("https://example.com")).toMatchObject({
      platform: null,
      error: null,
    });
  });

  it("asks for the domain by hand when Shopify is there but unnamed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ html: `<script src="//cdn.shopify.com/s/x.js"></script>` })));
    expect(await detectShopifyFromUrl("https://store.example.com")).toMatchObject({
      platform: "shopify",
      shopDomain: null,
      needsManualInput: true,
    });
  });
});
