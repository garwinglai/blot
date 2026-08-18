/**
 * Two sentences the assembler adds AFTER the art director has finished writing, and
 * which the art director therefore cannot argue with. Both were live bugs on 2026-08-18.
 *
 *  1. THE IDENTITY LOCK NAMES THE WRONG SUBJECT. It asks subjectVocabularyFor what this
 *     ADVERTISER sells — which is the right question when the photo is the advertiser's
 *     own product, and the wrong one the moment it is not. On a "Technology & SaaS"
 *     account the lock opens "Keep an interface shown in the provided image exactly as it
 *     is — keep its layout, its own text, and its colours exactly as shown", and it is
 *     the first and highest-weight sentence in the prompt. Given a photograph of a red
 *     top and white trousers, the model drew the interface it was promised: a nav bar, a
 *     headline, a SHOP NOW button and a row of colour swatches. The clothes, which
 *     nothing had locked, were redrawn into a different garment.
 *
 *  2. NOTHING EVER SAID THE FRAME WAS WORDLESS. The brief has a [TEXT] block, so the art
 *     director knew. The render prompt did not — so a lock mentioning text was the only
 *     thing in it with an opinion, and it won.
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

const MOCK_SCENE = "A model against a soft-beige wall in warm side light";
const PHOTO = ["https://red-top.png"];

const { artDirectAd } = await import("../artDirectAd");

beforeEach(() => {
  generateObjectWithFallback.mockReset().mockResolvedValue({
    object: { image_prompt: MOCK_SCENE },
  });
});

describe("the identity lock follows the PHOTO, not the account", () => {
  // The baseline, kept so the mechanism stays visible: this is correct behaviour when
  // the picture really is the advertiser's own interface.
  it("locks an interface for a software business advertising itself", async () => {
    const out = await artDirectAd({
      productImageUrls: PHOTO,
      business: { name: "Blot", industry: "Technology & SaaS" },
    });
    expect(out.prompt).toContain("Keep an interface shown in the provided image");
    expect(out.prompt).toContain("its own text");
  });

  it("locks a PRODUCT when the account is withheld, even on that same SaaS account", async () => {
    const out = await artDirectAd({
      productImageUrls: PHOTO,
      // What generateAdImage sends for an ad that is not the account's own.
      business: { name: null, industry: null, audience: null },
    });
    expect(out.prompt).toContain("Keep a product shown in the provided image");
    expect(out.prompt).toContain("same colors, materials, pattern, and label");
  });

  it("says nothing about an interface or its text once the account is withheld", async () => {
    const out = await artDirectAd({
      productImageUrls: PHOTO,
      business: { name: null, industry: null, audience: null },
    });
    expect(out.prompt).not.toMatch(/an interface/i);
    expect(out.prompt).not.toMatch(/its own text/i);
  });
});

describe("a wordless ad says so in the render prompt", () => {
  it("states what fills the surfaces instead", async () => {
    const out = await artDirectAd({ productImageUrls: PHOTO });
    expect(out.prompt).toContain("every surface in the frame is bare");
  });

  // ⚠️ POSITIVE ONLY. "no text" is read as "text" by a model with no negative prompting,
  // and this line's whole job is to sit beside a sentence that may already say the word.
  it("never spells the absence out as a prohibition", async () => {
    const out = await artDirectAd({ productImageUrls: PHOTO });
    expect(out.prompt).not.toMatch(/\bno text\b/i);
    expect(out.prompt).not.toMatch(/without any text/i);
  });

  it("leaves an ad that DOES carry copy alone", async () => {
    const out = await artDirectAd({ productImageUrls: PHOTO, headline: "50% OFF" });
    expect(out.prompt).not.toContain("every surface in the frame is bare");
    expect(out.prompt).toContain("Set each quoted string exactly as written");
  });
});
