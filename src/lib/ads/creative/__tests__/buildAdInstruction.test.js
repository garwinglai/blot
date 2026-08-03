import { describe, it, expect } from "vitest";
import { buildAdInstruction } from "../buildAdInstruction";

describe("buildAdInstruction", () => {
  it("returns empty string when there's no scene prompt", () => {
    expect(buildAdInstruction({ prompt: "" })).toBe("");
    expect(buildAdInstruction({ prompt: "   " })).toBe("");
  });

  it("locks the product's DESIGN (what it is), not its pose", () => {
    const out = buildAdInstruction({ prompt: "cozy Christmas living room" }).toLowerCase();
    expect(out).toContain("keep the product's design exactly as shown");
    expect(out).toMatch(/colors, materials, pattern, and label/);
    expect(out).toContain("do not redesign it");
  });

  // Locking "shape and proportions" forbade the thing that makes an ad an ad —
  // a pad half-out of a washing drum is draped and foreshortened. Identity is
  // fixed; how the product sits in the frame is the scene's business.
  it("explicitly frees the product to be posed by the scene", () => {
    const out = buildAdInstruction({ prompt: "coming out of a washing machine" }).toLowerCase();
    expect(out).toMatch(/posed however the scene needs/);
    expect(out).toMatch(/folded or draped, held, in use, or partly out of view/);
    expect(out).not.toMatch(/proportions/);
  });

  it("carries the user's scene verbatim and forbids invented props", () => {
    const out = buildAdInstruction({ prompt: "on a marble kitchen counter" });
    expect(out).toContain("on a marble kitchen counter");
    expect(out.toLowerCase()).toContain("do not add unrelated subjects");
  });

  it("grounds on the real product title + description", () => {
    const out = buildAdInstruction({
      prompt: "autumn vibe",
      products: [{ title: "Orthopedic Pet Bed", description: "Memory-foam bed for large dogs." }],
    });
    expect(out).toContain("Orthopedic Pet Bed");
    expect(out).toContain("Memory-foam bed for large dogs.");
  });

  // Regression: with the description stripped, "Ellie Pad" + a striped mat photo
  // read as a baby changing pad and the model generated a crying BABY for a dog
  // brand. A title and a photo do not always say what the product is FOR — the
  // description is the only place the category lives.
  it("carries the category word an image model needs to place the subject", () => {
    const out = buildAdInstruction({
      prompt: "in a living room",
      products: [{ title: "Ellie Pad", description: "A designer focused pet pee pad" }],
    });
    expect(out).toContain("pet pee pad");
  });

  it("caps a long description so the claims tail can't be drawn", () => {
    const long = `A pet pee pad. ${"claim ".repeat(200)}`;
    const out = buildAdInstruction({ prompt: "scene", products: [{ title: "Pad", description: long }] });
    expect(out).toContain("A pet pee pad.");
    expect(out).not.toContain("claim ".repeat(40));
  });

  it("still grounds on a description when there is no title", () => {
    const out = buildAdInstruction({ prompt: "scene", products: [{ description: "A pet pee pad" }] });
    expect(out).toContain("A pet pee pad");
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

  describe("no auto style anchor (user-provided images only)", () => {
    it("never injects a style-reference block — the look comes from the product + scene", () => {
      const out = buildAdInstruction({ prompt: "on a kitchen counter" }).toLowerCase();
      expect(out).not.toContain("style reference");
      // The product is still locked and the scene is still the only direction.
      expect(out).toContain("keep the product\u2019s design exactly as shown".replace("\u2019", "'"));
      expect(out).toContain("on a kitchen counter");
    });
  });

  describe("multiple products", () => {
    it("pluralizes the identity lock and tells the model to feature them together", () => {
      const out = buildAdInstruction({
        prompt: "both together in a cozy cabin",
        products: [{ title: "Ellie Pad" }, { title: "Leo Bed" }],
      });
      expect(out).toContain("2 products");
      expect(out.toLowerCase()).toContain("keep each product's design exactly as shown");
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
      expect(out).toContain("Leo Bed");
      expect(out).toContain("Washable pee pad.");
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
      expect(out.toLowerCase()).toContain("keep the product's design exactly as shown");
      expect(out).not.toContain("each product");
    });
  });
});

// The category is the only signal that works for EVERY product. A description
// helps only when whoever wrote it happened to name the species; "Ellie Pad" +
// a striped mat photo read as a baby changing pad and produced a crying baby
// for a dog brand. A drink, a bed, a blanket — nothing in the pixels says
// whether it's for a person or an animal.
describe("buildAdInstruction — who the product is for", () => {
  const business = {
    industry: "Pets & Animals",
    audience: "Design-obsessed pet parents who value modern home aesthetics and are willing to invest in premium accessories",
  };

  it("states the category so the right subject is staged", () => {
    const out = buildAdInstruction({ prompt: "in a living room", products: [{ title: "Ellie Pad" }], business });
    expect(out).toContain("Category: Pets & Animals.");
  });

  it("keeps only the audience's head noun phrase, not the positioning prose", () => {
    const out = buildAdInstruction({ prompt: "scene", products: [{ title: "Ellie Pad" }], business });
    expect(out).toContain("Who it's for: Design-obsessed pet parents.");
    expect(out).not.toContain("willing to invest");
    expect(out).not.toContain("premium");
  });

  it("works the other way round — a human product reads as human", () => {
    const out = buildAdInstruction({
      prompt: "scene",
      products: [{ title: "Cloud Duvet" }],
      business: { industry: "Home & Furniture", audience: "New parents furnishing a first home" },
    });
    expect(out).toContain("Category: Home & Furniture.");
    expect(out).toContain("Who it's for: New parents furnishing a first home.");
  });

  it("omits the block entirely when there's no brand context", () => {
    const out = buildAdInstruction({ prompt: "scene", products: [{ title: "Ellie Pad" }] });
    expect(out).not.toContain("Category:");
    expect(out).not.toContain("Who it's for:");
  });

  it("survives an audience that is one long unpunctuated run", () => {
    const out = buildAdInstruction({
      prompt: "scene",
      products: [{ title: "X" }],
      business: { industry: "Pets & Animals", audience: "a".repeat(300) },
    });
    expect(out).toMatch(/Who it's for: a{1,60}\./);
  });
});
