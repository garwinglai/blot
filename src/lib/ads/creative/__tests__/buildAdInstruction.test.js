import { describe, it, expect } from "vitest";
import { buildAdInstruction } from "../buildAdInstruction";

describe("buildAdInstruction", () => {
  it("returns empty string when there's no scene prompt", () => {
    expect(buildAdInstruction({ prompt: "" })).toBe("");
    expect(buildAdInstruction({ prompt: "   " })).toBe("");
  });

  it("locks product identity (keep it exactly as shown)", () => {
    const out = buildAdInstruction({ prompt: "cozy Christmas living room" }).toLowerCase();
    expect(out).toContain("keep the product exactly as shown");
    expect(out).toMatch(/shape, colors|do not redesign/);
  });

  it("carries the user's scene verbatim and forbids invented props", () => {
    const out = buildAdInstruction({ prompt: "on a marble kitchen counter" });
    expect(out).toContain("on a marble kitchen counter");
    expect(out.toLowerCase()).toContain("do not add unrelated subjects");
  });

  it("grounds on real product title + description when provided", () => {
    const out = buildAdInstruction({
      prompt: "autumn vibe",
      products: [{ title: "Orthopedic Pet Bed", description: "Memory-foam bed for large dogs." }],
    });
    expect(out).toContain("Orthopedic Pet Bed");
    expect(out).toContain("Memory-foam bed for large dogs.");
  });

  it("caps an over-long description so it grounds without bloating", () => {
    const long = "x".repeat(2000);
    const out = buildAdInstruction({ prompt: "scene", products: [{ description: long }] });
    expect(out).not.toContain("x".repeat(600));
  });

  it("bakes a quoted headline verbatim when given", () => {
    const out = buildAdInstruction({ prompt: "holiday sale scene", headline: "50% OFF" });
    expect(out).toContain('"50% OFF"');
  });

  it("contains NO hardcoded category example (contamination-pitfall guard)", () => {
    const out = buildAdInstruction({ prompt: "a bright clean scene" }).toLowerCase();
    // No leaked example brands/categories that the model could copy verbatim.
    expect(out).not.toMatch(/pee.?pad|nomohaus|whisker|santa hat|golden retriever/);
  });

  it("omits grounding lines cleanly when no product fields are given", () => {
    const out = buildAdInstruction({ prompt: "minimal studio shot" });
    expect(out).toContain("minimal studio shot");
    expect(out).not.toContain("Product:");
  });

  describe("style reference", () => {
    it("appends a style-only instruction when styleReference is true", () => {
      const out = buildAdInstruction({ prompt: "on a kitchen counter", styleReference: true });
      expect(out.toLowerCase()).toContain("style reference");
      expect(out.toLowerCase()).toContain("take only the look and feel");
      // Must NOT let the model copy the reference's contents.
      expect(out.toLowerCase()).toContain("do not copy its contents");
    });

    it("omits the style block entirely by default", () => {
      const out = buildAdInstruction({ prompt: "on a kitchen counter" });
      expect(out.toLowerCase()).not.toContain("style reference");
    });

    it("still locks the product identity even with a style reference", () => {
      const out = buildAdInstruction({ prompt: "warm scene", styleReference: true }).toLowerCase();
      expect(out).toContain("keep the product exactly as shown");
    });
  });

  describe("multiple products", () => {
    it("pluralizes the identity lock and tells the model to feature them together", () => {
      const out = buildAdInstruction({
        prompt: "both together in a cozy cabin",
        products: [{ title: "Ellie Pad" }, { title: "Leo Bed" }],
      });
      expect(out).toContain("2 products");
      expect(out.toLowerCase()).toContain("keep each product exactly as shown");
      expect(out.toLowerCase()).toMatch(/do not redesign, merge, or leave out/);
      expect(out).toContain("both together in a cozy cabin");
    });

    it("grounds each product that has catalog data", () => {
      const out = buildAdInstruction({
        prompt: "on a wooden table",
        products: [
          { title: "Ellie Pad", description: "Washable pee pad." },
          { title: "Leo Bed", description: "Memory-foam dog bed." },
        ],
      });
      expect(out).toContain("Ellie Pad");
      expect(out).toContain("Washable pee pad.");
      expect(out).toContain("Leo Bed");
      expect(out).toContain("Memory-foam dog bed.");
    });

    it("handles a mix of grounded and ungrounded products without leaking blanks", () => {
      const out = buildAdInstruction({
        prompt: "side by side",
        products: [{ title: "Ellie Pad" }, {}],
      });
      expect(out).toContain("2 products");
      expect(out).toContain("Product: Ellie Pad.");
      // Only one grounding line — the empty product adds nothing.
      expect(out.match(/Product:/g)).toHaveLength(1);
    });

    it("stays singular for a one-element products array", () => {
      const out = buildAdInstruction({ prompt: "minimal shot", products: [{ title: "Ellie Pad" }] });
      expect(out.toLowerCase()).toContain("keep the product exactly as shown");
      expect(out).not.toContain("each product");
    });
  });
});
