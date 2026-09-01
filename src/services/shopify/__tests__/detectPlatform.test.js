import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const dnsMock = vi.hoisted(() => ({ resolveCname: vi.fn(), resolve4: vi.fn() }));
vi.mock("dns", () => ({ promises: dnsMock }));

const { detectShopifyFromUrl } = await import("../detectPlatform");

/**
 * ⚠️ TWO DISTINCTIONS ARE UNDER TEST AND BOTH COST A REAL USER.
 *
 * "We read it and found nothing" is not "we could not read it": only the first
 * entitles anyone to say a site is not a Shopify store.
 *
 * And neither is the last word, because DNS answers when HTTP is refused. A
 * store behind Cloudflare hands a datacenter address an ordinary 200 of ordinary
 * HTML with no Shopify in it, which over HTTP is indistinguishable from a Wix
 * site. Live on nomohaus.com, whose owner was told their own store did not exist.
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

const reply = ({ status = 200, type = "text/html", html = "", poweredBy = null }) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: {
    get: (k) => (k.toLowerCase() === "content-type" ? type : k.toLowerCase() === "powered-by" ? poweredBy : null),
    has: () => false,
  },
  body: body(html),
});

const noDns = () => { throw new Error("ENODATA"); };

beforeEach(() => {
  dnsMock.resolveCname.mockReset().mockImplementation(noDns);
  dnsMock.resolve4.mockReset().mockImplementation(noDns);
});
afterEach(() => vi.unstubAllGlobals());

describe("detectShopifyFromUrl", () => {
  it("short-circuits a myshopify address without fetching or resolving", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(await detectShopifyFromUrl("blot-shop-2.myshopify.com")).toMatchObject({
      platform: "shopify",
      shopDomain: "blot-shop-2.myshopify.com",
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(dnsMock.resolveCname).not.toHaveBeenCalled();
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

  /** ⚠️ THE REGRESSION. A challenge page is a 200 of clean HTML. DNS knows better. */
  it("believes DNS when a challenge page hides the store", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ html: "<html><body>Just a moment...</body></html>" })));
    dnsMock.resolveCname.mockImplementation(async (n) =>
      n === "www.nomohaus.com" ? ["7fe222-36.myshopify.com."] : noDns());

    expect(await detectShopifyFromUrl("https://www.nomohaus.com")).toMatchObject({
      platform: "shopify",
      shopDomain: "7fe222-36.myshopify.com",
      needsManualInput: false,
      error: null,
    });
  });

  /** Shopify's shared entry point proves Shopify and names no store. */
  it("treats shops.myshopify.com as Shopify without a domain", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ html: "<html><body>blocked</body></html>" })));
    dnsMock.resolveCname.mockImplementation(async () => ["shops.myshopify.com."]);

    expect(await detectShopifyFromUrl("https://www.allbirds.com")).toMatchObject({
      platform: "shopify",
      shopDomain: null,
      needsManualInput: true,
    });
  });

  it("falls back to Shopify's apex address when there is no CNAME", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ status: 403, html: "<html>nope</html>" })));
    dnsMock.resolve4.mockImplementation(async () => ["23.227.38.32"]);

    expect(await detectShopifyFromUrl("https://nomohaus.com")).toMatchObject({
      platform: "shopify",
      needsManualInput: true,
    });
  });

  it("fills in a store name DNS knows and the page did not", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ html: `<script src="//cdn.shopify.com/s/x.js">` })));
    dnsMock.resolveCname.mockImplementation(async () => ["7fe222-36.myshopify.com."]);

    expect(await detectShopifyFromUrl("https://www.nomohaus.com")).toMatchObject({
      platform: "shopify",
      shopDomain: "7fe222-36.myshopify.com",
    });
  });

  it("reports a refused fetch as unreadable, not as an absent store", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ status: 403, html: "<html>challenge</html>" })));
    const result = await detectShopifyFromUrl("https://www.example.com");
    expect(result.platform).toBeNull();
    expect(result.error).toContain("403");
  });

  it("reports a non-page response as unreadable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ type: "application/json", html: "{}" })));
    expect((await detectShopifyFromUrl("https://api.example.com")).error).toBeTruthy();
  });

  it("reports an unreachable site as unreadable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("ECONNREFUSED"); }));
    expect((await detectShopifyFromUrl("https://example.com")).error).toBe("Could not reach website");
  });

  /** The one case that IS a verdict: read the page, asked DNS, no Shopify anywhere. */
  it("reports a clean negative only when HTTP and DNS both come back empty", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ html: "<html><body>A blog</body></html>" })));
    expect(await detectShopifyFromUrl("https://example.com")).toMatchObject({
      platform: null,
      shopDomain: null,
      error: null,
    });
    expect(dnsMock.resolveCname).toHaveBeenCalled();
  });

  it("survives DNS that never answers", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ html: "<html>plain</html>" })));
    dnsMock.resolveCname.mockImplementation(() => new Promise(() => {}));
    dnsMock.resolve4.mockImplementation(() => new Promise(() => {}));

    const result = await Promise.race([
      detectShopifyFromUrl("https://example.com"),
      new Promise((resolve) => setTimeout(() => resolve("hung"), 6000)),
    ]);
    expect(result).not.toBe("hung");
    expect(result.platform).toBeNull();
  }, 15000);
});
