/**
 * An ad the owner is making for SOMEONE ELSE'S product must not carry their account.
 *
 * Live 2026-08-18, dogfooded: the owner attached a photo of a red top and white
 * trousers, said "this product is not my brand so don't use my brandkit", and got back
 * a fabricated storefront — their own wordmark in a nav bar and again in the corner,
 * over an opening lock reading "Keep an interface shown in the provided image exactly as
 * it is — keep its layout, its own text, and its colours exactly as shown".
 *
 * Nothing malfunctioned. Every creative input on this path is keyed off the account, the
 * account's industry is "Technology & SaaS", and so the highest-weight sentence of a
 * fashion prompt told the image model its subject was software with text to preserve.
 * The instruction not to use the brandkit was in plain English and had no parameter to
 * land on, which is the bug these tests pin down.
 *
 * ⚠️ THE INDUSTRY IS THE LOAD-BEARING ONE. Withholding only the name and the logo leaves
 * `industry` choosing the subject vocabulary (subjectVocabularyFor) and the register
 * menu, and industry is what produced the storefront. All of it goes or none of it does.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const artDirectAd = vi.fn();
const resolveBrandLogoUrl = vi.fn();
const editImage = vi.fn();
const generateImage = vi.fn();

vi.mock("../../creativePhase/generation/artDirectAd", () => ({
  artDirectAd: (...a) => artDirectAd(...a),
}));
vi.mock("@/lib/ads/creative/resolveBrandLogo", () => ({
  resolveBrandLogoUrl: (...a) => resolveBrandLogoUrl(...a),
  resolveBrandLogoAssetId: async () => null,
}));
vi.mock("@/services/fal", () => ({
  editImage: (...a) => editImage(...a),
  generateImage: (...a) => generateImage(...a),
}));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => ({}) }));
vi.mock("@/lib/ai/shared/productImages", () => ({
  fetchProductGrounding: async () => null,
  resolveProductIdByName: async () => null,
}));
vi.mock("../emitGeneratedImage", () => ({ emitGeneratedImage: async (a) => ({ id: "img_1", prompt: a.prompt }) }));
vi.mock("../imageProgress", () => ({
  startImageProgress: () => ({ advance() {}, finish() {}, clear() {} }),
  SAVE_IMAGE_STEP: "save",
}));

const { generateAdImage } = await import("../generateAdImage");

// The real account this happened on: a SaaS company whose owner was making a clothing ad.
const CTX = {
  brandKit: {
    business_name: "Blot",
    industry: "Technology & SaaS",
    target_audience: "Ecommerce founders",
    colors: ["#795DA5"],
  },
};
const BASE = { productImageUrls: ["https://red-top.png"], angle: { label: "Wear it anywhere" } };

beforeEach(() => {
  artDirectAd.mockReset().mockResolvedValue({ prompt: "a directed prompt", summary: "a shot" });
  resolveBrandLogoUrl.mockReset().mockResolvedValue("https://blot-logo.png");
  editImage.mockReset().mockResolvedValue({ ok: true, url: "https://out.png" });
  generateImage.mockReset().mockResolvedValue({ ok: true, url: "https://t2i.png" });
});

const directedWith = () => artDirectAd.mock.calls[0][0];

describe("an ad for another brand withholds the account", () => {
  it("sends no industry, so the subject vocabulary cannot come from what THIS business sells", async () => {
    await generateAdImage(CTX, { ...BASE, forAnotherBrand: true });
    expect(directedWith().business.industry).toBeNull();
  });

  it("sends no business name", async () => {
    await generateAdImage(CTX, { ...BASE, forAnotherBrand: true });
    expect(directedWith().business.name).toBeNull();
  });

  it("sends no palette", async () => {
    await generateAdImage(CTX, { ...BASE, forAnotherBrand: true });
    expect(directedWith().brand).toBeNull();
  });

  it("composes no brand mark into the shot", async () => {
    await generateAdImage(CTX, { ...BASE, forAnotherBrand: true });
    expect(directedWith().brandMark).toBeNull();
  });

  it("never even resolves the logo artwork, so it cannot ride along as a render image", async () => {
    await generateAdImage(CTX, { ...BASE, forAnotherBrand: true });
    expect(resolveBrandLogoUrl).not.toHaveBeenCalled();
  });
});

describe("the owner's OWN ads are untouched", () => {
  it("still carries the name, industry, palette and mark", async () => {
    await generateAdImage(CTX, BASE);
    const d = directedWith();
    expect(d.business.name).toBe("Blot");
    expect(d.business.industry).toBe("Technology & SaaS");
    expect(d.brand.colors).toEqual(["#795DA5"]);
    expect(d.brandMark).toEqual({ name: "Blot", hasArtwork: true });
    expect(resolveBrandLogoUrl).toHaveBeenCalled();
  });
});
