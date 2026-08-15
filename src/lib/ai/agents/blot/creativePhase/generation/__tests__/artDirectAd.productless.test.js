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

// The stubbed scene, named so a test can subtract it and inspect ONLY what the
// assembler appended after the art director finished writing.
const MOCK_SCENE = "A founder closing a laptop, relieved, late afternoon light";

const { artDirectAd } = await import("../artDirectAd");

beforeEach(() => {
  generateObjectWithFallback.mockReset().mockResolvedValue({
    object: { image_prompt: MOCK_SCENE },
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

  // ⚠️⚠️ THE SCENE IS SENT ALONE. This used to prepend "there is no product photograph,
  // so build the whole frame from the SITUATION... that situation is the subject" — a
  // SECOND subject rule, in the highest-weight position, contradicting [THE MEDIUM],
  // which for software had already said the subject is one panel of readable interface.
  // The model blended them into a person at a desk beside an illegible laptop: the
  // literal "every SaaS ad is someone stressed at a laptop" complaint. The absence of a
  // photo is an INPUT (it picks the registers and craft line); it is not a directive.
  it("sends the scene ALONE, with no second subject rule bolted on front", async () => {
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).not.toMatch(/no product photograph/i);
    expect(out.prompt).not.toMatch(/that situation is the subject/i);
    // The scene itself, unprefixed, is the first thing the image model reads.
    expect(out.prompt.startsWith("A founder closing a laptop")).toBe(true);
  });

  it("still names no objects for a diffusion model to summon", async () => {
    // Positive phrasing only — a named prohibition draws the thing. Both Google's and
    // Fal's prompting guides say so, and this pipeline has the scars.
    const out = await artDirectAd({ productImageUrls: [] });
    for (const summoned of [/\bbox\b/i, /\bpackage\b/i, /fake app screen/i, /made-up interface/i]) {
      expect(out.prompt).not.toMatch(summoned);
    }
  });

  // The subject still has to be named — but to the ART DIRECTOR, before it writes,
  // where [THE MEDIUM] can rank it, NOT appended to the scene afterwards where it
  // competes with the shot already written. That ordering is the fix, and it is
  // asserted against the real builder in artDirectorBusinessType.test.js (this file
  // mocks buildArtDirectorPrompt, so it cannot see the real text).

  it("treats an array of nulls as no image", async () => {
    const out = await artDirectAd({ productImageUrls: [null, undefined] });
    expect(out.prompt).not.toContain("exactly as it is");
  });

  // ⚠️ THE CRAFT FLOOR MOVED INTO THE BRIEF — 2026-08-15. It used to be appended
  // after the finished scene ("reads as a small square in a busy feed", "square
  // 1:1 crop, no watermark"), which is the same appended-rule mistake the block
  // below documents: it cannot govern a scene already written, and the contrast
  // and legibility lines were ALREADY stated positively in [HOW TO WRITE IT], so
  // the append was a duplicate carrying a negative and a redundant ratio.
  //
  // That the guidance still reaches the model is asserted against the REAL brief
  // in artDirectorFrameShape.test.js — this file mocks buildArtDirectorPrompt to
  // a stub, so it is the wrong place to check the brief's contents.

  // ⚠️ THE MEDIUM IS NO LONGER APPENDED. It is an INPUT to the brief (asserted in
  // artDirectorBusinessType.test.js) because an appended rule cannot govern a scene
  // that is already written — a scene that said "a Meta ads automation dashboard"
  // came back with the Meta wordmark despite a trailing prohibition, and a scene
  // that asked for a legible six-string dashboard ignored a trailing "only a few
  // real words". These assert the SPLIT holds: nothing about what the picture
  // contains gets stapled on after the fact.
  it("appends nothing about the picture to a finished scene", async () => {
    const out = await artDirectAd({ productImageUrls: [] });
    // Medium and interface-crop do not trail the finished scene.
    expect(out.prompt).not.toMatch(/real photographic hardware/i);
    expect(out.prompt).not.toMatch(/show one area of the interface/i);
    // Nor does the framing: the ratio is an aspect_ratio PARAMETER on the render
    // call, so there is nothing mechanical left for the tail to carry.
    expect(out.prompt).not.toMatch(/\bcrop\b/i);
    expect(out.prompt).not.toMatch(/watermark/i);
  });

  /**
   * ⚠️ THE DURABLE GUARD, and the one that would have caught this whole class.
   *
   * Nano Banana / Gemini has no negative-prompt support — Google's image docs do
   * not mention the concept — so a prohibition is just a noun for the model to
   * draw. This file already records three separate times that lesson was learned
   * and re-learned locally ("a named prohibition SUMMONS the thing"), while the
   * assembled prompt kept accumulating them by append: a 2026-08-15 baseline went
   * out at ~420 words carrying 8 negations, four of them in the final position.
   * One said "once only" and the ad rendered its labels twice.
   *
   * Rules belong in the BRIEF, where they bind the art director's writing and can
   * be phrased as what to draw. Whatever is appended to the finished scene goes
   * to the image model verbatim, so it is held to the stricter standard.
   */
  it("appends no negation to the finished scene", async () => {
    const out = await artDirectAd({
      productImageUrls: [],
      headline: "Meta campaigns in 60 seconds.",
      cta: "Start free",
    });
    const appended = out.prompt.replace(MOCK_SCENE, "");
    expect(appended).not.toMatch(/\b(no|not|never|avoid|without|nothing|neither|nor)\b/i);
  });

  it("keeps the trademark backstop, stated as a fact about the frame", async () => {
    // Deliberately kept even though the brief is where it actually works: the
    // downside is another company's mark in a paid ad, not a worse picture.
    const out = await artDirectAd({ productImageUrls: [] });
    expect(out.prompt).toMatch(/every brand name and logo in the frame is this advertiser's own/i);
    // Still no defocus instruction anywhere — that was the contradiction.
    expect(out.prompt).not.toMatch(/out of focus/i);
  });
});
