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
      productTitle: "Orthopedic Pet Bed",
      productDescription: "Memory-foam bed for large dogs.",
    });
    expect(out).toContain("Orthopedic Pet Bed");
    expect(out).toContain("Memory-foam bed for large dogs.");
  });

  it("caps an over-long description so it grounds without bloating", () => {
    const long = "x".repeat(2000);
    const out = buildAdInstruction({ prompt: "scene", productDescription: long });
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
});
