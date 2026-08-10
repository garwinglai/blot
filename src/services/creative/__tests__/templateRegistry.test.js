import { describe, it, expect } from "vitest";
import {
  getTemplatesForAngle,
  getTemplateConfig,
  deriveBrandColors,
  deriveTypography,
} from "../templateRegistry";
import { FONT_STACK_TAIL } from "../renderFonts";

describe("getTemplatesForAngle", () => {
  it("returns templates that include benefit in their angles", () => {
    const result = getTemplatesForAngle("benefit");
    expect(result).toContain("bold_hook_product");
    expect(result).toContain("split_before_after");
    expect(result).toContain("problem_solution");
    expect(result.length).toBe(3);
  });

  it("returns social_proof_overlay for social_proof angle", () => {
    const result = getTemplatesForAngle("social_proof");
    expect(result).toContain("social_proof_overlay");
  });

  it("returns empty array for unknown angle", () => {
    expect(getTemplatesForAngle("unknown")).toEqual([]);
  });
});

describe("getTemplateConfig", () => {
  it("returns correct config for bold_hook_product", () => {
    const config = getTemplateConfig("bold_hook_product");
    expect(config).toEqual({
      component: "BoldHookProduct",
      angles: ["benefit", "curiosity"],
      anchor: "text",
    });
  });

  it("returns null for nonexistent template", () => {
    expect(getTemplateConfig("nonexistent")).toBeNull();
  });
});

describe("deriveBrandColors", () => {
  it("returns correct colors from a full brand kit", () => {
    const brandKit = {
      colors: [
        { role: "primary", hex: "#ff0000" },
        { role: "secondary", hex: "#00ff00" },
        { role: "accent", hex: "#0000ff" },
      ],
    };
    const result = deriveBrandColors(brandKit);
    expect(result.primary).toBe("#ff0000");
    expect(result.secondary).toBe("#00ff00");
    expect(result.accent).toBe("#0000ff");
    expect(result.background).toBe("#00ff00");
  });

  it("returns defaults when color roles are missing", () => {
    const brandKit = { colors: [{ role: "other", hex: "#abcdef" }] };
    const result = deriveBrandColors(brandKit);
    expect(result.primary).toBe("#1a1a1a");
    expect(result.secondary).toBe("#ffffff");
  });

  it("returns defaults for null brandKit", () => {
    const result = deriveBrandColors(null);
    expect(result.primary).toBe("#1a1a1a");
    expect(result.secondary).toBe("#ffffff");
  });

  it("returns white text for dark background", () => {
    const brandKit = {
      colors: [
        { role: "primary", hex: "#ff0000" },
        { role: "secondary", hex: "#1a1a1a" },
      ],
    };
    const result = deriveBrandColors(brandKit);
    expect(result.text).toBe("#ffffff");
  });

  it("returns dark text for light background", () => {
    const brandKit = {
      colors: [
        { role: "primary", hex: "#000000" },
        { role: "secondary", hex: "#ffffff" },
      ],
    };
    const result = deriveBrandColors(brandKit);
    expect(result.text).toBe("#1a1a1a");
  });
});

describe("deriveTypography", () => {
  it("leads the stack with the brand's own families", () => {
    const brandKit = {
      typography: [
        { role: "heading", family: "Montserrat" },
        { role: "body", family: "Open Sans" },
      ],
    };
    const result = deriveTypography(brandKit);
    expect(result.headingFamily).toMatch(/^"Montserrat",/);
    expect(result.bodyFamily).toMatch(/^"Open Sans",/);
    expect(result.headingWeight).toBe("700");
  });

  it("returns Inter fallback for empty array", () => {
    const result = deriveTypography({ typography: [] });
    expect(result.headingFamily).toMatch(/^"Inter",/);
    expect(result.bodyFamily).toMatch(/^"Inter",/);
  });

  // The whole point of returning a stack: a brand font that fails to download
  // must land on a face we chose, not on the browser default.
  it("always ends the stack with the inlined local face", () => {
    const withBrand = deriveTypography({ typography: [{ role: "heading", family: "Montserrat" }] });
    const withoutBrand = deriveTypography({ typography: [] });
    for (const stack of [withBrand.headingFamily, withBrand.bodyFamily, withoutBrand.headingFamily]) {
      expect(stack).toContain(FONT_STACK_TAIL);
      expect(stack.trim().endsWith("sans-serif")).toBe(true);
    }
  });
});
