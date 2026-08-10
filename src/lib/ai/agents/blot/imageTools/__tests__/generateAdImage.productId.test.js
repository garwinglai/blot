import { describe, it, expect, vi, beforeEach } from "vitest";

const { fetchProductGrounding, runEditImage, runGenerateImage, emitGeneratedImage, buildAdInstruction } = vi.hoisted(() => ({
  fetchProductGrounding: vi.fn(),
  runEditImage: vi.fn(),
  runGenerateImage: vi.fn(),
  emitGeneratedImage: vi.fn(),
  buildAdInstruction: vi.fn(() => "INSTRUCTION"),
}));
vi.mock("@/lib/ai/shared/productImages", () => ({ fetchProductGrounding }));
vi.mock("@/services/fal", () => ({ editImage: runEditImage, generateImage: runGenerateImage }));
vi.mock("../emitGeneratedImage", () => ({ emitGeneratedImage }));
vi.mock("@/lib/ads/creative/buildAdInstruction", () => ({ buildAdInstruction }));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => null }));
vi.mock("../imageProgress", () => ({
  startImageProgress: () => ({ advance: () => {}, finish: () => {}, clear: () => {} }),
  SAVE_IMAGE_STEP: "save",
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
    runGenerateImage.mockReset().mockResolvedValue({ ok: true, url: "https://fal/t2i.png" });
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

  // A catalog product with no photo on file used to end the turn with "attach a
  // product photo". It now builds the ad from the brief instead — the product's
  // title and description still ground it, only the pixels are missing.
  it("builds anyway when the id resolves no photo", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", image_url: null });
    const out = await generateAdImage(ctx, { productIds: ["066806ab"], prompt: "x" });
    expect(out.ok).toBe(true);
  });
});
