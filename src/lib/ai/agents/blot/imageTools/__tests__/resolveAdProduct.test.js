import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/ai/shared/productImages", () => ({
  fetchProductGrounding: vi.fn(async (_s, _u, id) => ({ image_url: `https://img/${id}.png`, title: `Product ${id}` })),
  resolveProductIdByName: vi.fn(async () => null),
}));
vi.mock("@/lib/ads/creative/resolveBrandLogo", () => ({ resolveBrandLogoAssetId: vi.fn(async () => null) }));

const { resolveAdProduct, productNotResolved } = await import("../resolveAdProduct");

/** A supabase stand-in: `products` rows for the catalog, `campaigns` for a live campaign's tag. */
function db({ products = [], campaignProduct = null } = {}) {
  const chain = (rows) => {
    const q = { select: () => q, eq: () => q, limit: async () => ({ data: rows }), maybeSingle: async () => ({ data: rows[0] || null }) };
    return q;
  };
  return { from: (t) => chain(t === "products" ? products : campaignProduct ? [{ product_id: campaignProduct }] : []) };
}

describe("resolveAdProduct: no product means ask, like a campaign", () => {
  it("asks which product when none is named, none is in focus, and the catalog has a choice", async () => {
    const out = await resolveAdProduct({ supabase: db({ products: [{ id: "p1" }, { id: "p2" }] }), userId: "u" }, {});
    expect(out).toEqual({ ok: false, needsProduct: true });
    expect(productNotResolved(out)).toMatchObject({ needs_clarification: "which_product" });
  });

  it("uses the catalog's only product without asking (owner call 2026-10-26)", async () => {
    const out = await resolveAdProduct({ supabase: db({ products: [{ id: "p1" }] }), userId: "u" }, {});
    expect(out).toMatchObject({ ok: true, productId: "p1", productUrls: ["https://img/p1.png"] });
  });

  it("uses the conversation's product in focus without asking", async () => {
    const out = await resolveAdProduct({ supabase: db({ products: [{ id: "p1" }] }), userId: "u", mentionScope: { activeProductId: "p9" } }, {});
    expect(out).toMatchObject({ ok: true, productId: "p9", productUrls: ["https://img/p9.png"] });
  });

  it("uses the live campaign's own product without asking", async () => {
    const out = await resolveAdProduct({ supabase: db({ products: [{ id: "p1" }], campaignProduct: "p7" }), userId: "u", activeCampaignId: "120" }, {});
    expect(out).toMatchObject({ ok: true, productId: "p7" });
  });

  it("goes on without a product when the catalog is empty, or the ad is of their screenshot or photo", async () => {
    const empty = await resolveAdProduct({ supabase: db(), userId: "u" }, {});
    const screen = await resolveAdProduct({ supabase: db({ products: [{ id: "p1" }] }), userId: "u" }, { screen: true });
    const photo = await resolveAdProduct({ supabase: db({ products: [{ id: "p1" }] }), userId: "u" }, { productImageUrls: ["https://their/photo.png"] });
    expect(empty).toMatchObject({ ok: true, productId: null });
    expect(screen).toMatchObject({ ok: true, productId: null });
    expect(photo).toMatchObject({ ok: true, productUrls: ["https://their/photo.png"] });
  });

  it("a named id always wins over the focus", async () => {
    const out = await resolveAdProduct({ supabase: db({ products: [{ id: "p1" }] }), userId: "u", mentionScope: { activeProductId: "p9" } }, { productIds: ["p2"] });
    expect(out.productId).toBe("p2");
  });
});
