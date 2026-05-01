import { describe, it, expect, beforeEach, vi } from "vitest";
import { _resetCacheForTests } from "../diagnosticCache";

vi.mock("@/services/integrations/shopify", () => ({
  createShopifyClient: vi.fn(() => ({
    graphql: vi.fn(async () => ({
      data: { productByHandle: { variants: { edges: [
        { node: { inventoryQuantity: 5 } },
        { node: { inventoryQuantity: 10 } },
      ] } } },
    })),
  })),
}));

import { check } from "../inventoryCheck";

function makeAdmin(integration) {
  return {
    from() {
      const b = {
        select() { return b; },
        eq() { return b; },
        async maybeSingle() { return { data: integration, error: null }; },
      };
      return b;
    },
  };
}

describe("inventoryCheck — atc_failure stack (master §17)", () => {
  beforeEach(() => _resetCacheForTests());

  it("skips on missing inputs", async () => {
    expect(await check({})).toEqual({ status: "skipped", reason: "missing_inputs" });
  });

  it("skips on missing productHandle", async () => {
    const r = await check({ adminClient: makeAdmin({ shop: "x", access_token: "t" }), userId: "u" });
    expect(r.status).toBe("skipped");
    expect(r.reason).toBe("no_product_handle");
  });

  it("skips when shopify not connected", async () => {
    const r = await check({ adminClient: makeAdmin(null), userId: "u", productHandle: "tee" });
    expect(r.status).toBe("skipped");
    expect(r.reason).toBe("shopify_not_connected");
  });

  it("aggregates inventory across variants → in_stock when ≥ threshold", async () => {
    const r = await check({ adminClient: makeAdmin({ shop: "x", access_token: "t" }), userId: "u", productHandle: "tee" });
    expect(r.status).toBe("in_stock");
    expect(r.total_units).toBe(15);
  });
});
