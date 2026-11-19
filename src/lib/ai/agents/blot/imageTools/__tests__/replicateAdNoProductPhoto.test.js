/**
 * A productless replication — the advertiser has a logo and no product photo.
 *
 * This used to be a flat refusal: the "nothing to feature" check ran BEFORE
 * resolveBrandLogoUrl, so a business whose only stored artwork is its logo was
 * told "No product image to feature" and asked to go upload an image it had
 * already uploaded. Meanwhile buildReplicationInstruction has a purpose-built
 * branch for exactly this (keyed on whether there is a SUBJECT, not on element
 * count) and the CAMPAIGN path — generateOneCreative — was already using it.
 * Same capability, two paths, only one of them refused.
 *
 * It is not a silent auto-build either. With no product photo the HERO of the ad
 * is invented, and that is the advertiser's call: wrong for a physical product,
 * and not something to discover after the generation was paid for. So a plain
 * call asks, and only their explicit yes renders.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const makeChatAds = vi.fn();
const resolveBrandLogoUrl = vi.fn();

// Drawn on the one writer since migration item 4 (2026-10-03): the reference is read and followed.
vi.mock("../makeChatAds", () => ({ makeChatAds: (...a) => makeChatAds(...a) }));
vi.mock("@/lib/ads/creative/v2/reference/readReference", () => ({ readReference: async () => ({ kind: "product hero", layout: "l", look: "k", photo: null, words: [] }) }));
vi.mock("../resolveAdProduct", () => ({ resolveAdProduct: async (_c, { productImageUrls }) => ({ ok: true, productId: null, productUrls: productImageUrls, title: null }) }));
vi.mock("../chatAdProgress", () => ({ chatAdProgress: () => ({ settle: () => {}, fail: () => {}, finish: () => {}, next: () => {} }) }));
vi.mock("@/lib/ads/creative/resolveBrandLogo", () => ({
  resolveBrandLogoUrl: (...a) => resolveBrandLogoUrl(...a),
}));
vi.mock("@/lib/ads/creative/measureImageRatio", () => ({
  measureImageRatio: async () => "1:1",
}));

const { createReplicateAdTool } = await import("../replicateAd");

const REFERENCE = "https://x.co/reference-ad.webp";
const LOGO = "https://x.co/logo.png";
const PRODUCT = "https://x.co/product.jpg";

/** Context with a flagged reference ad and NO product image. */
const ctx = (over = {}) => ({
  history: [],
  imageUrls: [REFERENCE],
  referenceImageUrls: [REFERENCE],
  referenceableProducts: [],
  brandKit: { business_name: "Blot" },
  ...over,
});

const run = (args = {}, over = {}) =>
  createReplicateAdTool(ctx(over)).execute({ fidelity: "exact", ...args });

beforeEach(() => {
  makeChatAds.mockReset().mockResolvedValue({ ads: [{ entry: { id: "img_1" }, idea: { argument: "a" }, ad: { hook: "h" } }], checkThese: [] });
  resolveBrandLogoUrl.mockReset().mockResolvedValue(LOGO);
});

describe("no product photo, but a logo on file", () => {
  it("asks instead of refusing", async () => {
    const out = JSON.parse(await run());

    expect(out.needs_clarification).toBe("no_product_photo");
    expect(out.error).toBeUndefined();
    // The old copy sent them to find an image they had already uploaded.
    expect(JSON.stringify(out)).not.toMatch(/No product image to feature/);
  });

  it("says plainly that the hero image would be invented", async () => {
    const out = JSON.parse(await run());
    expect(out.what_would_we_do ?? out.what_we_would_do).toMatch(/invent/i);
    expect(out.suggestion).toMatch(/screenshot|photo/i);
  });

  it("spends nothing while it is asking", async () => {
    await run();
    expect(makeChatAds).not.toHaveBeenCalled();
  });

  it("draws once the user has actually said yes, following the reference with nothing featured", async () => {
    const out = JSON.parse(await run({ no_product_photo_ok: true }));
    expect(out.generated_images).toEqual([{ id: "img_1" }]);
    expect(makeChatAds).toHaveBeenCalledOnce();
    const call = makeChatAds.mock.calls[0][1];
    expect(call.reference).toMatchObject({ url: REFERENCE, mode: "exact" });
    expect(call.product.productUrls).toEqual([]);
    expect(call.aspectRatio).toBe("1:1");
  });
});

describe("no product photo and no logo either (2026-11-19)", () => {
  beforeEach(() => resolveBrandLogoUrl.mockResolvedValue(null));

  it("asks first, without promising a logo it does not have", async () => {
    const out = JSON.parse(await run());
    expect(out.needs_clarification).toBe("no_product_photo");
    expect(out.what_we_would_do).not.toMatch(/logo/);
    expect(makeChatAds).not.toHaveBeenCalled();
  });

  it("draws once the owner says go: the image model makes the hero, as every other path does", async () => {
    const out = JSON.parse(await run({ no_product_photo_ok: true }));
    expect(out.needs_clarification).toBeUndefined();
    expect(makeChatAds).toHaveBeenCalledTimes(1);
    expect(makeChatAds.mock.calls[0][1].product.productUrls).toEqual([]);
  });
});

describe("a product photo IS available", () => {
  it("never asks: it builds, featuring the product", async () => {
    const out = JSON.parse(
      await run({}, { referenceableProducts: [{ url: PRODUCT, label: "Pullover" }] }),
    );
    expect(out.needs_clarification).toBeUndefined();
    expect(out.generated_images).toBeTruthy();
    expect(makeChatAds.mock.calls[0][1].product.productUrls).toEqual([PRODUCT]);
  });
});

describe("no reference ad at all", () => {
  it("asks which image is the reference, and never reaches the product question", async () => {
    const out = JSON.parse(
      await run({}, { imageUrls: [], referenceImageUrls: [], referenceableProducts: [] }),
    );

    // The pre-existing ambiguity gate runs first and wins. What matters for this
    // change is that the productless path did NOT swallow the missing reference
    // and offer to invent a whole ad out of a logo.
    expect(out.needs_clarification).toBe("which_image_is_the_reference");
    expect(out.needs_clarification).not.toBe("no_product_photo");
    expect(makeChatAds).not.toHaveBeenCalled();
  });

  it("does not render even when the model claims the productless consent", async () => {
    await run(
      { no_product_photo_ok: true },
      { imageUrls: [], referenceImageUrls: [], referenceableProducts: [] },
    );

    expect(makeChatAds).not.toHaveBeenCalled();
  });
});
