import { describe, it, expect, vi } from "vitest";

// Mock the two URL resolvers so the test stays pure (no DB / storage).
vi.mock("@/lib/ai/shared/productImages", () => ({
  resolveProductImages: vi.fn(async (_s, _u, ids) =>
    Object.fromEntries(ids.map((id) => [id, `https://cdn/prod/${id}.jpg`])),
  ),
}));
vi.mock("@/services/assets/resolveAssetUrls", () => ({
  resolveAssetUrls: vi.fn(async (_s, _u, ids) =>
    Object.fromEntries(ids.map((id) => [id, `https://cdn/asset/${id}.jpg`])),
  ),
}));

import { resolveCreativeSeedImages } from "../resolveCreativeSeedImages";

const supabase = {};
const userId = "u1";

describe("resolveCreativeSeedImages — server-side seed resolution", () => {
  it("collects this-turn uploads and prior-turn uploads (newest first)", async () => {
    const seeds = await resolveCreativeSeedImages({
      supabase, userId,
      imageUrls: ["https://up/now.jpg"],
      history: [
        { role: "user", metadata: { image_urls: ["https://up/old.jpg"] } },
        { role: "assistant", metadata: {} },
      ],
    });
    expect(seeds.map((s) => s.url)).toEqual(["https://up/now.jpg", "https://up/old.jpg"]);
    expect(seeds.every((s) => s.productId === null)).toBe(true);
  });

  it("resolves @-mentioned products with productId grounding", async () => {
    const seeds = await resolveCreativeSeedImages({
      supabase, userId,
      mentionScope: { current: { products: [{ id: "p1" }] }, history: { products: [{ id: "p2" }] } },
    });
    expect(seeds).toEqual([
      { url: "https://cdn/prod/p1.jpg", productId: "p1" },
      { url: "https://cdn/prod/p2.jpg", productId: "p2" },
    ]);
  });

  it("includes #-mentioned assets (no product grounding)", async () => {
    const seeds = await resolveCreativeSeedImages({
      supabase, userId,
      mentionScope: { current: { assets: [{ id: "a1" }] } },
    });
    expect(seeds).toEqual([{ url: "https://cdn/asset/a1.jpg", productId: null }]);
  });

  it("dedups by storage path even when the signed token rotated", async () => {
    const seeds = await resolveCreativeSeedImages({
      supabase, userId,
      imageUrls: ["https://s/object/x.jpg?token=AAA"],
      history: [{ role: "user", metadata: { image_urls: ["https://s/object/x.jpg?token=BBB"] } }],
    });
    expect(seeds).toHaveLength(1);
  });

  it("caps the seed set to the reference budget (6)", async () => {
    const seeds = await resolveCreativeSeedImages({
      supabase, userId,
      imageUrls: Array.from({ length: 10 }, (_, i) => `https://up/${i}.jpg`),
    });
    expect(seeds).toHaveLength(6);
  });

  it("returns an empty array when nothing was shared", async () => {
    const seeds = await resolveCreativeSeedImages({ supabase, userId });
    expect(seeds).toEqual([]);
  });

  it("orders uploads before products before assets", async () => {
    const seeds = await resolveCreativeSeedImages({
      supabase, userId,
      imageUrls: ["https://up/u.jpg"],
      mentionScope: { current: { products: [{ id: "p1" }], assets: [{ id: "a1" }] } },
    });
    expect(seeds.map((s) => s.url)).toEqual([
      "https://up/u.jpg",
      "https://cdn/prod/p1.jpg",
      "https://cdn/asset/a1.jpg",
    ]);
  });
});
