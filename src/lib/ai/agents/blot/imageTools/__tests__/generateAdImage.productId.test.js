import { describe, it, expect, vi, beforeEach } from "vitest";

const { fetchProductGrounding, runEditImage, runGenerateImage, emitGeneratedImage, buildAdInstruction } = vi.hoisted(() => ({
  fetchProductGrounding: vi.fn(),
  runEditImage: vi.fn(),
  runGenerateImage: vi.fn(),
  emitGeneratedImage: vi.fn(),
  buildAdInstruction: vi.fn(() => "INSTRUCTION"),
}));
vi.mock("@/lib/ai/shared/productImages", () => ({
  fetchProductGrounding,
  resolveProductIdByName: async () => null,
}));
vi.mock("@/services/fal", () => ({ editImage: runEditImage, generateImage: runGenerateImage }));
vi.mock("../emitGeneratedImage", () => ({ emitGeneratedImage }));
vi.mock("@/lib/ads/creative/buildAdInstruction", () => ({ buildAdInstruction }));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => null }));
vi.mock("../imageProgress", () => ({
  startImageProgress: () => ({ advance() {}, next() {}, append: () => 0, finish() {}, clear() {} }),
  CHECK_STEP: "Checking it over",
  REDRAW_STEP: "Drawing it again",
}));

import { generateAdImage } from "../generateAdImage";

/**
 * ⚠️ THE CHAT PROMPT-APPROVAL GATE IS GONE (2026-09-08). A call to generateAdImage
 * now RENDERS — there is no draft turn, no draft_id, and no second approval. The
 * only thing standing between "generate an ad" and a picture is generate_ad's
 * owner_said gate, one door up, which asks about the ANGLE.
 *
 * These tests used to drive a second call carrying a draft_id to reach the render.
 * They now just call once, which is the whole point of the change.
 */
const ctx = () => ({
  userId: "u1",
  conversationId: "c1",
  conversation: { metadata: {} },
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { metadata: {} }, error: null }) }) }),
      }),
      update: () => ({ eq: () => ({ eq: async () => ({ error: null }) }) }),
    }),
  },
});

/**
 * The pinned campaign chat can name a product but cannot reach its image URL
 * (consult_product_catalog reports has_image and withholds the URL). If ids alone
 * don't resolve a photo, the model scavenges the nearest URL — which is the brand
 * logo, and it gets rendered AS the product.
 */
describe("generateAdImage — product id alone", () => {
  beforeEach(() => {
    fetchProductGrounding.mockReset();
    buildAdInstruction.mockClear();
    runEditImage.mockReset().mockResolvedValue({ ok: true, url: "https://fal/out.png" });
    runGenerateImage.mockReset().mockResolvedValue({ ok: true, url: "https://fal/t2i.png" });
    emitGeneratedImage.mockReset().mockResolvedValue({ id: "img1", url: "https://store/img1.png" });
  });

  it("resolves the catalog photo when only a product_id is passed", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", description: "A designer pee pad", image_url: "https://store/ellie.jpg" });

    const out = await generateAdImage(ctx(), { productIds: ["066806ab"], prompt: "in a warm living room" });

    expect(out.ok).toBe(true);
    expect(runEditImage).toHaveBeenCalledWith(expect.objectContaining({ imageUrls: ["https://store/ellie.jpg"] }));
  });

  it("renders on the FIRST call — no draft, no second approval", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", image_url: "https://store/ellie.jpg" });

    const out = await generateAdImage(ctx(), { productIds: ["066806ab"], prompt: "x" });

    expect(out.awaiting).toBeUndefined();
    expect(out.draft_id).toBeUndefined();
    expect(out.entry).toBeTruthy();
    expect(runEditImage).toHaveBeenCalledOnce();
  });

  it("grounds the shot in the product's real title and description", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", description: "A designer pee pad", image_url: "https://store/ellie.jpg" });

    await generateAdImage(ctx(), { productIds: ["066806ab"], prompt: "in a warm living room" });

    expect(buildAdInstruction).toHaveBeenCalledWith(expect.objectContaining({
      products: [expect.objectContaining({ title: "Ellie Pad", url: "https://store/ellie.jpg" })],
    }));
  });

  it("still prefers an image the owner actually attached", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", image_url: "https://store/ellie.jpg" });
    await generateAdImage(ctx(), { productImageUrls: ["https://upload/theirs.jpg"], productIds: ["066806ab"], prompt: "x" });
    expect(runEditImage).toHaveBeenCalledWith(expect.objectContaining({ imageUrls: ["https://upload/theirs.jpg"] }));
  });

  // A catalog product with no photo on file used to end the turn with "attach a
  // product photo". It builds from the brief instead — the title and description
  // still ground it, only the pixels are missing.
  it("builds anyway when the id resolves no photo", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", image_url: null });
    const out = await generateAdImage(ctx(), { productIds: ["066806ab"], prompt: "x" });
    expect(out.ok).toBe(true);
  });
});

/**
 * ⚠️⚠️ THE LOGO IS NOT THE PRODUCT. Dogfooded 2026-08-11: Blot offered "the Blot logo" as
 * the anchor image for a SaaS ad and passed it as the product. The image model did what a
 * product reference means — it built packaging around it — and a software subscription
 * shipped as a cardboard box full of cables and chargers. generate_ad's own description
 * already forbids passing a logo; the description was not enough.
 */
describe("a logo passed as the product", () => {
  const LOGO_ID = "logo-asset-9999";
  const logoCtx = () => ({
    ...ctx(),
    supabase: {
      ...ctx().supabase,
      from: (table) => table === "assets"
        ? {
            select: () => ({
              eq: () => ({
                or: () => ({ order: () => ({ limit: async () => ({ data: [{ id: LOGO_ID }] }) }) }),
              }),
            }),
          }
        : ctx().supabase.from(table),
    },
  });

  beforeEach(() => {
    buildAdInstruction.mockClear();
    fetchProductGrounding.mockResolvedValue(null);
  });

  it("drops it and builds the productless ad instead", async () => {
    const out = await generateAdImage(logoCtx(), {
      productImageUrls: [`https://cdn/assets/${LOGO_ID}/mark.png`],
    });
    expect(out.ok).toBe(true);
    // Never sent as a reference, so nothing can build packaging around it.
    expect(buildAdInstruction).toHaveBeenCalledWith(
      expect.objectContaining({ products: expect.not.arrayContaining([
        expect.objectContaining({ url: expect.stringContaining(LOGO_ID) }),
      ]) }),
    );
  });

  it("still keeps a REAL product photo alongside", async () => {
    const out = await generateAdImage(logoCtx(), {
      productImageUrls: ["https://cdn/assets/real-product/photo.png"],
    });
    expect(out.ok).toBe(true);
    expect(buildAdInstruction).toHaveBeenCalledWith(
      expect.objectContaining({ products: expect.arrayContaining([
        expect.objectContaining({ url: "https://cdn/assets/real-product/photo.png" }),
      ]) }),
    );
  });
});
