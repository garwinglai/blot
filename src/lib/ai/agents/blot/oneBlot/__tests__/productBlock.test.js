/**
 * Dogfood 2026-10-30 (Allbirds): ideas came back across four products, and the product was asked
 * only at "make the first 2". The product is settled before the ideas now.
 */
import { describe, it, expect, vi } from "vitest";

const grounding = vi.fn();
vi.mock("@/lib/ai/shared/productImages", () => ({ fetchProductGrounding: (...a) => grounding(...a), resolveProductIdByName: async () => null }));
vi.mock("@/lib/ads/creative/resolveBrandLogo", () => ({ resolveBrandLogoAssetId: async () => null }));

const { renderProductBlock, loadProductBlock } = await import("../productBlock");
const { productForChat } = await import("../../imageTools/resolveAdProduct");

/** A supabase stub whose products table holds these ids. */
const db = (ids) => ({ from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: ids.map((id) => ({ id })) }) }) }) }) });

describe("the product, before any ideas", () => {
  it("asks first when nothing is in focus and they sell more than one", async () => {
    const state = await productForChat({ supabase: db(["a", "b"]), userId: "u" });
    expect(state).toEqual({ needsProduct: true });
    expect(renderProductBlock(state)).toMatch(/Before any ideas or ads, ask in one short line which product/);
  });

  it("uses the product in focus, else the catalog's only one, else none", async () => {
    expect(await productForChat({ supabase: db(["a", "b"]), userId: "u", mentionScope: { activeProductId: "b" } })).toEqual({ productId: "b" });
    expect(await productForChat({ supabase: db(["a"]), userId: "u" })).toEqual({ productId: "a" });
    expect(await productForChat({ supabase: db([]), userId: "u" })).toEqual({ productId: null });
  });

  // Name and price only (owner call 2026-10-31): the description's feature lines became the angles.
  it("names the product and its price, never its description, and renders nothing with no catalog", async () => {
    grounding.mockResolvedValue({ title: "Merino Wool Runner", price: "$98", description: "A wool  sneaker.\nMachine washable." });
    const block = await loadProductBlock({ supabase: db(["a"]), userId: "u" });
    expect(block).toMatch(/^\[THE PRODUCT\] The ads in this chat are for Merino Wool Runner, \$98\./);
    expect(block).not.toMatch(/wool sneaker|Machine washable/);
    expect(block).toMatch(/Every angle is for this product/);
    expect(await loadProductBlock({ supabase: db([]), userId: "u" })).toBeNull();
  });
});
