import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createMetaClient } from "../oauth";

const BUSINESS_PERMISSION_ERROR = {
  error: {
    message: "(#100) Requires business_management permission to access the field.",
    type: "OAuthException",
    code: 100,
  },
};

function jsonResponse(body) {
  return { json: async () => body };
}

describe("createMetaClient", () => {
  let calls;

  beforeEach(() => {
    calls = [];
    process.env.META_APP_ID = "app_123";
    process.env.META_APP_SECRET = "secret_456";
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function mockFetch(handler) {
    global.fetch = vi.fn(async (url) => {
      calls.push(new URL(url));
      return jsonResponse(handler(new URL(url)));
    });
  }

  describe("getAdAccounts", () => {
    it("asks for business{id,name} when the token allows it", async () => {
      mockFetch(() => ({ data: [{ id: "act_1", business: { id: "b1", name: "Biz" } }] }));

      const result = await createMetaClient("tok").getAdAccounts();

      expect(calls).toHaveLength(1);
      expect(calls[0].searchParams.get("fields")).toContain("business{id,name}");
      expect(result.data[0].business.id).toBe("b1");
    });

    // Regression: a live user whose token lacks business_management made
    // /me/adaccounts throw #100, which propagated out of the embedded-signup
    // route as a 500 and blocked the whole Meta connect.
    it("retries without the business field when business_management is missing", async () => {
      mockFetch((url) =>
        url.searchParams.get("fields").includes("business")
          ? BUSINESS_PERMISSION_ERROR
          : { data: [{ id: "act_1", tasks: ["ADVERTISE"] }] },
      );

      const result = await createMetaClient("tok").getAdAccounts();

      expect(calls).toHaveLength(2);
      expect(calls[1].searchParams.get("fields")).not.toContain("business");
      expect(result.data[0].id).toBe("act_1");
    });

    it("still throws on unrelated Meta errors", async () => {
      mockFetch(() => ({
        error: { message: "Invalid OAuth access token.", code: 190 },
      }));

      await expect(createMetaClient("tok").getAdAccounts()).rejects.toThrow(
        "Invalid OAuth access token.",
      );
      expect(calls).toHaveLength(1);
    });
  });

  describe("debugToken", () => {
    // Regression: authenticating /debug_token with the token under inspection
    // fails for anyone who isn't an app owner or developer, so the granular
    // business-grant filter never ran in production.
    it("authenticates with the app token, not the inspected token", async () => {
      mockFetch(() => ({ data: { granular_scopes: [] } }));

      await createMetaClient("user_tok").debugToken();

      expect(calls[0].searchParams.get("input_token")).toBe("user_tok");
      expect(calls[0].searchParams.get("access_token")).toBe("app_123|secret_456");
    });

    it("throws when app credentials are not configured", async () => {
      delete process.env.META_APP_SECRET;
      mockFetch(() => ({}));

      await expect(createMetaClient("tok").debugToken()).rejects.toThrow(
        "META_APP_ID and META_APP_SECRET must be configured",
      );
    });
  });
});
