import { describe, it, expect } from "vitest";
import { formatBrandContext } from "../formatBrandContext";

/**
 * The kit's pain points, use cases and origin story were retired 2026-09-29.
 * Old branding rows still hold them, so the formatter must ignore them rather
 * than rely on them being empty.
 */
const kit = {
  business_name: "Acme",
  tagline: "Wool shoes",
  value_props: ["Machine washable"],
  brand_voice_examples: ["Walk on it."],
  positioning_notes: "Premium, not luxury",
  pain_points: ["blisters on long walks"],
  use_cases: ["commuting in the rain"],
  brand_story: "Started in a garage.",
};

describe("formatBrandContext and the retired buyer fields", () => {
  for (const mode of ["default", "creative"]) {
    it(`does not render them in ${mode} mode`, () => {
      const out = formatBrandContext(kit, { mode });
      expect(out).not.toMatch(/Pain points|Use cases|Brand story/);
      expect(out).not.toMatch(/blisters|commuting|garage/);
    });
  }

  it("still renders the tagline and the rest of the creative feedstock", () => {
    const out = formatBrandContext(kit, { mode: "creative" });
    expect(out).toContain("Tagline: Wool shoes");
    expect(out).toContain("Walk on it.");
    expect(out).toContain("Positioning: Premium, not luxury");
  });
});
