import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  mintShopifyToken,
  refreshShopifyToken,
  describeTokenError,
  ShopifyGrantError,
} from "../tokenGrant";

/**
 * ⚠️ THE BARREL IS TESTED SEPARATELY FROM THE MODULE, BECAUSE ONLY THE BUILD
 * CAUGHT THE LAST GAP. `REQUIRED_SCOPES` was added to tokenGrant.js and not to
 * index.js, and every test here still passed while the connect route would have
 * thrown on `undefined.filter` for every single merchant. Unit tests that import
 * the module directly cannot see that; this one imports the way callers do.
 */
describe("the barrel exports what routes import", () => {
  it("re-exports every name the connect route uses", async () => {
    const barrel = await import("../index");
    for (const name of [
      "mintShopifyToken",
      "refreshShopifyToken",
      "describeTokenError",
      "ShopifyGrantError",
      "REQUIRED_SCOPES",
      "validateShopDomain",
      "createShopifyClient",
    ]) {
      expect(barrel[name], `${name} is missing from the shopify barrel`).toBeDefined();
    }
  });

  it("asks for the two scopes the walkthrough tells people to tick", async () => {
    const { REQUIRED_SCOPES } = await import("../index");
    expect(REQUIRED_SCOPES).toEqual(["read_products", "read_orders"]);
  });
});

const SHOP = "teststore.myshopify.com";
const ARGS = { shop: SHOP, clientId: "abc123", clientSecret: "shpss_secret" };

function respond(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

beforeEach(() => {
  global.fetch = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("mintShopifyToken", () => {
  it("posts the client credentials grant form-encoded, not as JSON", async () => {
    global.fetch.mockResolvedValue(respond(200, { access_token: "shpat_x", scope: "read_products", expires_in: 86399 }));

    await mintShopifyToken(ARGS);

    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toBe(`https://${SHOP}/admin/oauth/access_token`);
    expect(init.headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    // The sibling authorization-code exchange posts JSON to this same URL. If
    // this ever becomes a JSON body, Shopify stops issuing tokens.
    expect(init.body).toBeInstanceOf(URLSearchParams);
    expect(init.body.get("grant_type")).toBe("client_credentials");
    expect(init.body.get("client_id")).toBe("abc123");
    expect(init.body.get("client_secret")).toBe("shpss_secret");
  });

  it("returns the token, scope and lifetime", async () => {
    global.fetch.mockResolvedValue(
      respond(200, { access_token: "shpat_x", scope: "read_products,read_orders", expires_in: 86399 }),
    );
    const out = await mintShopifyToken(ARGS);
    expect(out).toEqual({ accessToken: "shpat_x", scope: "read_products,read_orders", expiresIn: 86399 });
  });

  it("falls back to 24h when Shopify omits expires_in", async () => {
    // A missing lifetime must never become a token we treat as valid forever.
    global.fetch.mockResolvedValue(respond(200, { access_token: "shpat_x" }));
    expect((await mintShopifyToken(ARGS)).expiresIn).toBe(86399);
  });

  it("reads shop_not_permitted as the wrong-organization case", async () => {
    // The single most likely real failure: the merchant built the app under a
    // different Shopify account than the one that owns the store.
    global.fetch.mockResolvedValue(respond(401, { error: "shop_not_permitted" }));
    await expect(mintShopifyToken(ARGS)).rejects.toMatchObject({ reason: "wrong_org" });
  });

  it("reads a 401 as bad keys", async () => {
    global.fetch.mockResolvedValue(respond(401, { error: "invalid_client" }));
    await expect(mintShopifyToken(ARGS)).rejects.toMatchObject({ reason: "bad_keys" });
  });

  it("reads a 404 as no such shop", async () => {
    global.fetch.mockResolvedValue(respond(404, {}));
    await expect(mintShopifyToken(ARGS)).rejects.toMatchObject({ reason: "no_such_shop" });
  });

  it("does not blame the keys when the network fails", async () => {
    global.fetch.mockRejectedValue(new Error("getaddrinfo ENOTFOUND"));
    await expect(mintShopifyToken(ARGS)).rejects.toMatchObject({ reason: "unreachable" });
  });

  it("refuses to call Shopify with a missing field", async () => {
    await expect(mintShopifyToken({ shop: SHOP, clientId: "", clientSecret: "s" })).rejects.toBeInstanceOf(
      ShopifyGrantError,
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("describeTokenError", () => {
  it("names the next action for every reason", () => {
    for (const reason of ["wrong_org", "bad_keys", "no_such_shop", "unreachable", "anything-else"]) {
      const msg = describeTokenError(reason);
      expect(msg.length).toBeGreaterThan(0);
      // Shopify's own vocabulary is meaningless to a store owner staring at
      // three boxes. None of it should reach them.
      expect(msg).not.toMatch(/invalid_client|shop_not_permitted|oauth|grant/i);
    }
  });
});

describe("refreshShopifyToken", () => {
  function stubDb() {
    const update = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
    return { from: vi.fn().mockReturnValue({ update }), _update: update };
  }

  const ROW = {
    id: "row-1",
    refresh_token: "shpss_secret",
    metadata: { client_id: "abc123", shop_domain: SHOP },
  };

  it("mints a token and persists it with an expiry", async () => {
    global.fetch.mockResolvedValue(
      respond(200, { access_token: "shpat_new", scope: "read_products,read_orders", expires_in: 86399 }),
    );
    const db = stubDb();

    const token = await refreshShopifyToken(db, ROW);

    expect(token).toBe("shpat_new");
    const written = db._update.mock.calls[0][0];
    expect(written.access_token).toBe("shpat_new");
    expect(written.scopes).toEqual(["read_products", "read_orders"]);
    expect(new Date(written.token_expires_at).getTime()).toBeGreaterThan(Date.now());
  });

  it("throws rather than silently minting nothing when the row has no keys", async () => {
    // An OAuth-era row. It should never reach here (its token_expires_at is
    // null, so getValidToken treats it as permanent), and if it does we want a
    // named failure instead of something that reads like a network blip.
    await expect(refreshShopifyToken(stubDb(), { id: "x", metadata: {} })).rejects.toBeInstanceOf(
      ShopifyGrantError,
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
