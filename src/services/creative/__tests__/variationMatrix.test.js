import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/ads/business/tiers", () => ({
  BUDGET_TIERS: {
    tier_0: { creatives: { min: 3, max: 5 } },
    tier_1: { creatives: { min: 6, max: 8 } },
    tier_2: { creatives: { min: 8, max: 12 } },
    tier_3: { creatives: { min: 10, max: 20 } },
  },
}));

import { buildVariationMatrix } from "../variationMatrix";

const baseExperiment = {
  angle_id: "benefit",
  hooks: ["Hook A", "Hook B", "Hook C"],
  headlines: ["Headline 1", "Headline 2"],
  ctas: ["Shop Now", "Learn More"],
};

const baseImages = [
  { id: "img1", url: "https://example.com/1.png" },
  { id: "img2", url: "https://example.com/2.png" },
];

const baseColors = { primary: "#ff0000", secondary: "#ffffff", text: "#1a1a1a" };
const baseTypo = { headingFamily: "Inter", bodyFamily: "Inter", headingWeight: "700" };

describe("buildVariationMatrix", () => {
  it("returns variations for a valid experiment", () => {
    const result = buildVariationMatrix({
      experiment: baseExperiment,
      productImages: baseImages,
      logo: "https://example.com/logo.png",
      budgetTier: "tier_1",
      brandColors: baseColors,
      typography: baseTypo,
    });
    expect(result.length).toBeGreaterThan(0);
    expect(result[0]).toHaveProperty("templateKey");
    expect(result[0]).toHaveProperty("hookText");
    expect(result[0]).toHaveProperty("dimensions");
  });

  it("caps output at budget tier max (tier_0 = 5)", () => {
    const result = buildVariationMatrix({
      experiment: baseExperiment,
      productImages: baseImages,
      logo: null,
      budgetTier: "tier_0",
      brandColors: baseColors,
      typography: baseTypo,
    });
    expect(result.length).toBeLessThanOrEqual(5);
  });

  it("returns empty array when no hooks provided", () => {
    const result = buildVariationMatrix({
      experiment: { ...baseExperiment, hooks: [] },
      productImages: baseImages,
      logo: null,
      budgetTier: "tier_0",
      brandColors: baseColors,
      typography: baseTypo,
    });
    expect(result).toEqual([]);
  });

  it("returns empty array when angle has no matching templates", () => {
    const result = buildVariationMatrix({
      experiment: { ...baseExperiment, angle_id: "nonexistent_angle" },
      productImages: baseImages,
      logo: null,
      budgetTier: "tier_0",
      brandColors: baseColors,
      typography: baseTypo,
    });
    expect(result).toEqual([]);
  });

  it("each eligible template appears at least once", () => {
    const result = buildVariationMatrix({
      experiment: baseExperiment,
      productImages: baseImages,
      logo: null,
      budgetTier: "tier_2",
      brandColors: baseColors,
      typography: baseTypo,
    });
    const templates = new Set(result.map((v) => v.templateKey));
    // benefit angle has: bold_hook_product, split_before_after, problem_solution
    expect(templates.has("bold_hook_product")).toBe(true);
    expect(templates.has("split_before_after")).toBe(true);
    expect(templates.has("problem_solution")).toBe(true);
  });

  it("no two consecutive variations have the same template key", () => {
    const result = buildVariationMatrix({
      experiment: baseExperiment,
      productImages: baseImages,
      logo: null,
      budgetTier: "tier_2",
      brandColors: baseColors,
      typography: baseTypo,
    });
    for (let i = 1; i < result.length; i++) {
      expect(result[i].templateKey).not.toBe(result[i - 1].templateKey);
    }
  });

  it("tier_0 only produces 1:1 and 4:5 ratios (no 9:16)", () => {
    const result = buildVariationMatrix({
      experiment: baseExperiment,
      productImages: baseImages,
      logo: null,
      budgetTier: "tier_0",
      brandColors: baseColors,
      typography: baseTypo,
    });
    const ratios = result.map((v) => v.aspectRatio);
    expect(ratios).not.toContain("9:16");
  });

  it("tier_2 includes 9:16 ratio", () => {
    const result = buildVariationMatrix({
      experiment: baseExperiment,
      productImages: baseImages,
      logo: null,
      budgetTier: "tier_2",
      brandColors: baseColors,
      typography: baseTypo,
    });
    const ratios = result.map((v) => v.aspectRatio);
    expect(ratios).toContain("9:16");
  });

  it("assigns headlines and CTAs round-robin", () => {
    const result = buildVariationMatrix({
      experiment: {
        ...baseExperiment,
        hooks: ["H1", "H2", "H3", "H4"],
        headlines: ["HL-A", "HL-B"],
        ctas: ["CTA-X", "CTA-Y"],
      },
      productImages: [{ id: "img1", url: "https://example.com/1.png" }],
      logo: null,
      budgetTier: "tier_2",
      brandColors: baseColors,
      typography: baseTypo,
    });
    const headlines = result.map((v) => v.headline);
    const ctas = result.map((v) => v.ctaText);
    // With multiple hooks, we expect different headlines due to round-robin
    expect(new Set(headlines).size).toBeGreaterThan(1);
    expect(new Set(ctas).size).toBeGreaterThan(1);
  });

  it("works with no product images (uses null image)", () => {
    const result = buildVariationMatrix({
      experiment: baseExperiment,
      productImages: [],
      logo: null,
      budgetTier: "tier_0",
      brandColors: baseColors,
      typography: baseTypo,
    });
    expect(result.length).toBeGreaterThan(0);
    expect(result[0].productImageUrl).toBeNull();
  });
});
