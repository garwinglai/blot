import { describe, it, expect, vi, beforeEach } from "vitest";

const { fetchProductGrounding, runEditImage, emitGeneratedImage, buildAdInstruction } = vi.hoisted(() => ({
  fetchProductGrounding: vi.fn(),
  runEditImage: vi.fn(),
  emitGeneratedImage: vi.fn(),
  buildAdInstruction: vi.fn(() => "INSTRUCTION"),
}));
vi.mock("@/lib/ai/shared/productImages", () => ({ fetchProductGrounding }));
vi.mock("@/services/fal", () => ({ editImage: runEditImage }));
vi.mock("../emitGeneratedImage", () => ({ emitGeneratedImage }));
vi.mock("@/lib/ads/creative/buildAdInstruction", () => ({ buildAdInstruction }));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => null }));
vi.mock("../imageProgress", () => ({
  startImageProgress: () => ({ advance: () => {}, finish: () => {}, clear: () => {} }),
  SAVE_TO_LIBRARY_STEP: "save",
}));

import { generateAdImage } from "../generateAdImage";

const ctx = { supabase: {}, userId: "u1", conversationId: "c1" };

/**
 * The pinned campaign chat can name a product but cannot reach its image URL
 * (consult_product_catalog reports has_image and withholds the URL). If ids alone
 * don't resolve a photo, the model scavenges the nearest URL — which is the brand
 * logo, and it gets rendered AS the product.
 */
describe("generateAdImage — product id alone", () => {
  beforeEach(() => {
    fetchProductGrounding.mockReset();
    runEditImage.mockReset().mockResolvedValue({ ok: true, url: "https://fal/out.png" });
    emitGeneratedImage.mockReset().mockResolvedValue({ id: "img1", url: "https://store/img1.png" });
  });

  it("resolves the catalog photo when only a product_id is passed", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", description: "A designer pee pad", image_url: "https://store/ellie.jpg" });

    const out = await generateAdImage(ctx, { productIds: ["066806ab"], prompt: "in a warm living room" });

    expect(out.ok).toBe(true);
    expect(runEditImage).toHaveBeenCalledWith(expect.objectContaining({ imageUrls: ["https://store/ellie.jpg"] }));
    // The real title/description ground the scene, not just the pixels.
    expect(buildAdInstruction).toHaveBeenCalledWith(expect.objectContaining({
      products: [expect.objectContaining({ title: "Ellie Pad", url: "https://store/ellie.jpg" })],
    }));
  });

  it("still prefers an image the owner actually attached", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", image_url: "https://store/ellie.jpg" });
    await generateAdImage(ctx, { productImageUrls: ["https://upload/theirs.jpg"], productIds: ["066806ab"], prompt: "x" });
    expect(runEditImage).toHaveBeenCalledWith(expect.objectContaining({ imageUrls: ["https://upload/theirs.jpg"] }));
  });

  it("says what's missing when the id resolves no photo", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", image_url: null });
    const out = await generateAdImage(ctx, { productIds: ["066806ab"], prompt: "x" });
    expect(out.ok).toBe(false);
    expect(out.suggestion).toMatch(/product's id|attach/i);
  });
});
