/**
 * The identity lock is only meaningful when there is an image to protect.
 *
 * It used to be prepended unconditionally: "Keep the product shown in the
 * provided image exactly as it is" went to the model even when no image was
 * provided. That is an instruction about nothing, and models resolve it the
 * worst possible way — by inventing a product and then faithfully guarding the
 * thing they invented. A concept ad for a SaaS came back centred on a made-up
 * physical box.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const generateObjectWithFallback = vi.fn();
vi.mock("@/lib/ai", () => ({
  generateObjectWithFallback: (...a) => generateObjectWithFallback(...a),
}));
vi.mock("../buildArtDirectorPrompt", () => ({
  buildArtDirectorPrompt: () => "brief",
  registerForAdIndex: () => null,
}));

const { artDirectAd } = await import("../artDirectAd");

beforeEach(() => {
  generateObjectWithFallback.mockReset().mockResolvedValue({
    object: { image_prompt: "A founder closing a laptop, relieved, late afternoon light" },
  });
});

describe("with a real product image", () => {
  it("locks the product's identity", async () => {
    const out = await artDirectAd({ productImageUrls: ["https://product.png"] });
    expect(out.prompt).toContain("exactly as it is");
    expect(out.prompt).not.toMatch(/no product photograph/i);
  });
});

describe("with no product image", () => {
  it("never claims there is a provided image", async () => {
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).not.toContain("provided image");
    expect(out.prompt).not.toContain("exactly as it is");
  });

  it("names the subject instead of listing objects not to draw", async () => {
    // This used to read "Do NOT invent a physical product, box, device, or
    // package, and do not show a fake app screen or made-up interface" — which
    // both names five things for a diffusion model to draw and contradicts the
    // software craft floor, where showing the interface IS the ad. Saying what the
    // subject IS does the same job. Both Google's and Fal's prompting guides call
    // for positive phrasing for exactly this reason.
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).toMatch(/no product photograph/i);
    expect(out.prompt).toMatch(/that situation is the subject/i);
    for (const summoned of [/\bbox\b/i, /\bpackage\b/i, /fake app screen/i, /made-up interface/i]) {
      expect(out.prompt).not.toMatch(summoned);
    }
  });

  it("still points the shot at a subject rather than leaving it empty", async () => {
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).toMatch(/situation|person, the moment/i);
  });

  it("treats an array of nulls as no image", async () => {
    const out = await artDirectAd({ productImageUrls: [null, undefined] });
    expect(out.prompt).not.toContain("exactly as it is");
  });

  // The craft floor is no longer one fixed sentence — its opener varies by
  // business type, so this asserts the UNIVERSAL tail. A productless business
  // resolves to software, whose floor deliberately drops the bare "photorealistic"
  // wording because that single word is what produced a stock person at a laptop
  // on every software ad.
  it("keeps the craft floor in both modes", async () => {
    const withProduct = await artDirectAd({ productImageUrls: ["https://p.png"] });
    const without = await artDirectAd({ productImageUrls: [] });
    for (const out of [withProduct, without]) {
      expect(out.prompt).toMatch(/reads as a small square in a busy feed/i);
      expect(out.prompt).toMatch(/square 1:1 crop/i);
    }
  });

  // ⚠️ THE MEDIUM IS NO LONGER APPENDED. It is an INPUT to the brief (asserted in
  // artDirectorBusinessType.test.js) because an appended rule cannot govern a scene
  // that is already written — a scene that said "a Meta ads automation dashboard"
  // came back with the Meta wordmark despite a trailing prohibition, and a scene
  // that asked for a legible six-string dashboard ignored a trailing "only a few
  // real words". These assert the SPLIT holds: nothing about what the picture
  // contains gets stapled on after the fact.
  it("appends only what a scene cannot absorb", async () => {
    const out = await artDirectAd({ productImageUrls: [] });
    // Mechanical, so it stays: framing and output format.
    expect(out.prompt).toMatch(/square 1:1 crop, no watermark/i);
    expect(out.prompt).toMatch(/reads as a small square in a busy feed/i);
    // Medium and interface-crop no longer trail the finished scene.
    expect(out.prompt).not.toMatch(/real photographic hardware/i);
    expect(out.prompt).not.toMatch(/show one area of the interface/i);
  });

  it("keeps the trademark line as a one-sentence backstop", async () => {
    // Deliberately kept even though the brief is where it actually works: the
    // downside is another company's mark in a paid ad, not a worse picture.
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).toMatch(/no brand name or logo belonging to any company other than this advertiser/i);
    // Still no defocus instruction anywhere — that was the contradiction.
    expect(out.prompt).not.toMatch(/out of focus/i);
  });
});
