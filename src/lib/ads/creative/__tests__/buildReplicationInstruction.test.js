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
