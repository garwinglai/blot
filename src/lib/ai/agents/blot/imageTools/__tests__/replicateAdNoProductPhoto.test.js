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

const renderCreativeChecked = vi.fn();
const resolveBrandLogoUrl = vi.fn();
const buildReplicationInstruction = vi.fn(() => "INSTRUCTION");

vi.mock("@/lib/ai/agents/blot/creativePhase/generation/renderCreativeChecked", () => ({
  renderCreativeChecked: (...a) => renderCreativeChecked(...a),
}));
vi.mock("@/lib/ads/creative/resolveBrandLogo", () => ({
  resolveBrandLogoUrl: (...a) => resolveBrandLogoUrl(...a),
}));
vi.mock("@/lib/ads/creative/buildReplicationInstruction", () => ({
  buildReplicationInstruction: (...a) => buildReplicationInstruction(...a),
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
  renderCreativeChecked.mockReset().mockResolvedValue({ ok: true, entry: { id: "img_1" } });
  resolveBrandLogoUrl.mockReset().mockResolvedValue(LOGO);
  buildReplicationInstruction.mockClear();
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
    expect(renderCreativeChecked).not.toHaveBeenCalled();
  });

  it("renders once the user has actually said yes", async () => {
    const out = JSON.parse(await run({ no_product_photo_ok: true }));

    expect(out.generated_images).toBeTruthy();
    expect(renderCreativeChecked).toHaveBeenCalledOnce();
  });

  it("sends the reference and the logo, in that order, and nothing else", async () => {
    await run({ no_product_photo_ok: true });

    const { renderArgs } = renderCreativeChecked.mock.calls[0][0];
    expect(renderArgs.imageUrls).toEqual([REFERENCE, LOGO]);
  });

  it("hands the instruction a logo-only element set, so it takes the productless branch", async () => {
    await run({ no_product_photo_ok: true });

    // hasSubject === false is what makes it re-render the hero area rather than
    // "place the provided product" while pointing at a logo.
    expect(buildReplicationInstruction).toHaveBeenCalledWith(
      expect.objectContaining({ elements: [{ role: "logo" }] }),
    );
  });

  it("records no source image, since nothing was featured", async () => {
    await run({ no_product_photo_ok: true });
    const { renderArgs } = renderCreativeChecked.mock.calls[0][0];
    expect(renderArgs.destination.sourceImageUrl).toBeNull();
  });
});

describe("no product photo and no logo either", () => {
  beforeEach(() => resolveBrandLogoUrl.mockResolvedValue(null));

  it("still refuses — there is genuinely nothing of theirs to put in the ad", async () => {
    const out = JSON.parse(await run());

    expect(out.error).toBe("No product image to feature.");
    expect(renderCreativeChecked).not.toHaveBeenCalled();
  });

  it("refuses even when the model claims consent, because consent cannot conjure artwork", async () => {
    const out = JSON.parse(await run({ no_product_photo_ok: true }));

    expect(out.error).toBe("No product image to feature.");
    expect(renderCreativeChecked).not.toHaveBeenCalled();
  });
});

describe("a product photo IS available", () => {
  it("never asks — it just builds, exactly as before", async () => {
    const out = JSON.parse(
      await run({}, { referenceableProducts: [{ url: PRODUCT, label: "Pullover" }] }),
    );

    expect(out.needs_clarification).toBeUndefined();
    expect(out.generated_images).toBeTruthy();
    const { renderArgs } = renderCreativeChecked.mock.calls[0][0];
    expect(renderArgs.imageUrls).toEqual([REFERENCE, PRODUCT, LOGO]);
  });

  it("keeps the product as the subject and the logo last", async () => {
    await run({}, { referenceableProducts: [{ url: PRODUCT, label: "Pullover" }] });

    const { elements } = buildReplicationInstruction.mock.calls[0][0];
    expect(elements).toHaveLength(2);
    expect(elements[0].role).not.toBe("logo");
    expect(elements[1]).toEqual({ role: "logo" });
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
    expect(renderCreativeChecked).not.toHaveBeenCalled();
  });

  it("does not render even when the model claims the productless consent", async () => {
    await run(
      { no_product_photo_ok: true },
      { imageUrls: [], referenceImageUrls: [], referenceableProducts: [] },
    );

    expect(renderCreativeChecked).not.toHaveBeenCalled();
  });
});
