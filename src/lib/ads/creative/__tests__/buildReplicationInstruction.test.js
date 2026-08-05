import { describe, it, expect } from "vitest";
import { buildReplicationInstruction } from "../buildReplicationInstruction";

describe("buildReplicationInstruction", () => {
  it("frames the first image as a style reference, not content to copy", () => {
    const out = buildReplicationInstruction({ elements: [{ role: "product" }] }).toLowerCase();
    expect(out).toContain("first image is a reference ad");
    expect(out).toMatch(/composition, framing/);
    // IP-safety: never reproduce the reference's text/logos or its product/person.
    expect(out).toMatch(/do not copy its text, logos/);
    expect(out).toMatch(/specific\s+product or person/);
  });

  it("counts every image (reference + elements)", () => {
    const out = buildReplicationInstruction({ elements: [{ role: "product" }, { role: "person" }] });
    expect(out).toContain("You are given 3 image(s)");
  });

  it("locks a product element's identity (keep it exactly as shown)", () => {
    const out = buildReplicationInstruction({ elements: [{ role: "product" }] }).toLowerCase();
    expect(out).toContain("the second image is a product");
    expect(out).toMatch(/keep its design exactly as shown/);
    expect(out).toMatch(/do not redesign it/);
  });

  it("preserves a person's face and likeness for a person element", () => {
    const out = buildReplicationInstruction({ elements: [{ role: "person" }] }).toLowerCase();
    expect(out).toContain("the second image is a person");
    expect(out).toMatch(/face, hair, skin tone, and likeness unchanged/);
    expect(out).toMatch(/do not alter their identity/);
  });

  it("addresses each element by its ordinal position", () => {
    const out = buildReplicationInstruction({
      elements: [{ role: "product" }, { role: "person" }],
    }).toLowerCase();
    expect(out).toContain("the second image is a product");
    expect(out).toContain("the third image is a person");
  });

  it("defaults an unspecified role to the product identity lock", () => {
    const out = buildReplicationInstruction({ elements: [{}] }).toLowerCase();
    expect(out).toContain("the second image is a product");
  });

  it("carries the user's direction faithfully without inventing props", () => {
    const out = buildReplicationInstruction({
      elements: [{ role: "product" }],
      prompt: "keep the product front and center",
    });
    expect(out).toContain("Direction: keep the product front and center.");
    expect(out).toMatch(/do not add unrelated subjects or props/i);
  });

  it("quotes in-image headline text verbatim", () => {
    const out = buildReplicationInstruction({
      elements: [{ role: "product" }],
      headline: "50% OFF",
    });
    expect(out).toContain('Add the text "50% OFF"');
  });

  it("omits direction and headline lines when not provided", () => {
    const out = buildReplicationInstruction({ elements: [{ role: "product" }] });
    expect(out).not.toMatch(/Direction:/);
    expect(out).not.toMatch(/Add the text/);
  });

  it("handles no elements without throwing (reference-only count of 1)", () => {
    const out = buildReplicationInstruction({ elements: [] });
    expect(out).toContain("You are given 1 image(s)");
    expect(out).toMatch(/recreates the reference's style/);
  });

  it("includes an element note in parentheses when provided", () => {
    const out = buildReplicationInstruction({
      elements: [{ role: "person", note: "the founder" }],
    });
    expect(out).toContain("(the founder)");
  });
});

describe("buildReplicationInstruction — fidelity: exact", () => {
  const exact = (args = {}) =>
    buildReplicationInstruction({ elements: [{ role: "product" }], fidelity: "exact", ...args });

  it("names what to KEEP instead of stacking up prohibitions", () => {
    // Google's nano-banana guidance is explicit: describe what you want, not
    // what you don't. The prohibition-heavy version restaged the shot anyway.
    const out = exact().toLowerCase();
    expect(out).toMatch(/use the first image as an exact layout template/);
    expect(out).toMatch(/composition, crop, camera angle, background, lighting/);
    expect(out).toMatch(/position, size, and styling of every text block/);
    expect(out).not.toMatch(/do not restage|do not reinterpret|do not re-crop|do not .improve./);
  });

  it("does not tell the model the product can be posed freely", () => {
    // The template already dictates the pose. Leaving the inspired-mode "posed
    // however the composition needs" in contradicts that, and contradictory
    // instructions are what send the model off to restage the shot.
    const out = exact().toLowerCase();
    expect(out).not.toMatch(/posed however the composition needs/);
    expect(out).toMatch(/keep its own shape and proportions true/);
    // Inspired keeps the free-pose licence, which is correct there.
    const loose = buildReplicationInstruction({ elements: [{ role: "product" }] }).toLowerCase();
    expect(loose).toMatch(/posed however the composition needs/);
  });

  it("drops the inspired-mode wording that invites a new scene", () => {
    // This is the whole bug: "imitate its overall look" + "build a new
    // advertising image" is an instruction to make something similar.
    const out = exact().toLowerCase();
    expect(out).not.toMatch(/imitate its overall look/);
    expect(out).not.toMatch(/build a new advertising image/);
    expect(out).not.toMatch(/recreates the reference's style/);
  });

  it("places the product where the reference's product sat", () => {
    const out = exact().toLowerCase();
    expect(out).toMatch(/place the provided product into the spot the reference's product occupies/);
    expect(out).toMatch(/same scale, angle, and lighting/);
    expect(out).toMatch(/keep its design exactly as shown/); // shared identity lock
  });

  it("sets the headline in the reference's own type when given wording", () => {
    const out = exact({ headline: "50% OFF" });
    expect(out).toContain('Set the main headline to "50% OFF"');
    expect(out.toLowerCase()).toMatch(/same typeface, weight, and colour as the text it replaces/);
    // Never the inspired-mode "find a nice spot" phrasing.
    expect(out).not.toMatch(/Add the text/);
  });

  it("KEEPS and rewrites the remaining text rather than deleting it", () => {
    // The bug this replaced: with no headline supplied, exact mode used to strip
    // every text block, returning a bare product render with the whole ad — the
    // banner, headline, and offer bar — gone. The text placement IS the layout.
    for (const args of [{}, { headline: "50% OFF" }]) {
      const out = exact(args).toLowerCase();
      expect(out).toMatch(/keep every other text block in place and rewrite its wording/);
      expect(out).not.toMatch(/remove every piece of text/);
    }
  });

  it("blocks the competitor's brand marks AND their unverifiable claims", () => {
    // Carrying over a review count or discount would put another company's
    // numbers on the user's ad as a factual claim about their business.
    for (const args of [{}, { headline: "50% OFF" }]) {
      const out = exact(args).toLowerCase();
      expect(out).toMatch(/leave out the reference's logo and watermark/);
      expect(out).toMatch(/review counts, star ratings, or discount figures/);
      expect(out).toMatch(/write the brand name as the user's own/);
    }
  });

  it("still carries an explicit user direction when there is one", () => {
    const out = exact({ prompt: "make the background warmer" });
    expect(out).toContain("Direction: make the background warmer.");
  });

  it("leaves inspired mode as the default for callers that pass nothing", () => {
    const out = buildReplicationInstruction({ elements: [{ role: "product" }] }).toLowerCase();
    expect(out).toMatch(/imitate its overall look/);
    expect(out).not.toMatch(/reproduce it exactly as a template/);
  });
});
