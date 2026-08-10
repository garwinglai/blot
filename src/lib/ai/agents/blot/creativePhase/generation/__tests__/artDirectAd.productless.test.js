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

  it("explicitly forbids inventing a product", async () => {
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).toMatch(/do not invent a/i);
    expect(out.prompt).toMatch(/no product photograph/i);
  });

  it("forbids faking an app screen, the SaaS version of the same mistake", async () => {
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).toMatch(/fake app screen|made-up interface/i);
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
      expect(out.prompt).toMatch(/reads instantly as a small square in a busy feed/i);
    }
  });

  it("rules out illustration as well as stock photography", async () => {
    // Correcting the stock-photo failure by banning photorealism swung the
    // output all the way to a cartoon desk scene, which is not an ad either.
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).toMatch(/no cartoon/i);
    expect(out.prompt).toMatch(/no generic person at a laptop/i);
  });
});
