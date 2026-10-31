import { describe, it, expect } from "vitest";
import { formatBusinessContext } from "../businessContext";

/**
 * ⚠️ ONE SOURCE (owner call 2026-10-27): the chat reads the facts the owner edits in Business
 * Context, the same ones the ad writer reads, not the old kit summary of fields nobody can see.
 */
const kit = {
  business_id: "b1",
  business_name: "Harbor",
  industry: "Home Services",
  business_description: "Kitchen remodels in Austin.",
  target_audience: "Austin homeowners",
  website_url: "https://harbor.example",
  words_to_avoid: ["cheap"],
  restricted_topics: [{ topic: "Prices on the ad", reason: "every job is quoted" }],
  colors: [{ role: "primary", hex: "#123456" }],
  assets: [{ is_logo: true, source_url: "https://cdn/logo.png" }, { file_name: "kitchen.jpg", asset_category: "lifestyle", source_url: "https://cdn/k.jpg" }],
  // Legacy fields the owner can no longer see: none of these may render.
  value_props: ["Integrates seamlessly"],
  positioning_notes: "Premium positioning",
  visual_style_tags: ["moody"],
  ad_guidance: { headline_style: "punchy" },
  typography: [{ family: "styles" }],
};
const facts = [
  { kind: "how_it_works", text: "One crew does the whole job", source: "owner" },
  { kind: "proof", text: "5-year warranty", source: "site" },
];

describe("[BUSINESS CONTEXT] comes from Business Context", () => {
  const out = formatBusinessContext(kit, facts);

  it("carries the facts, the buyer, words to avoid and off-limits", () => {
    expect(out).toContain("[THE CLIENT] Harbor (Home Services)");
    expect(out).toContain("One crew does the whole job");
    expect(out).toContain("5-year warranty");
    expect(out).toContain("Austin homeowners");
    expect(out).toContain("Never use: cheap");
    expect(out).toMatch(/Off-limits: Prices on the ad/);
  });

  it("adds what the tools need: website, the real logo, one brand color", () => {
    expect(out).toContain("Website: https://harbor.example");
    expect(out).toContain("![logo](https://cdn/logo.png)");
    expect(out).toContain("Brand color: #123456");
  });

  // Images ride only when asked for (the brand context tool), never in every chat prompt.
  it("lists shared images only when asked", () => {
    expect(out).not.toContain("kitchen.jpg (lifestyle)");
    expect(formatBusinessContext(kit, facts, { images: true })).toContain("kitchen.jpg (lifestyle)");
  });

  it("never renders the legacy fields, and never calls a screenshot a logo", () => {
    for (const legacy of ["Integrates seamlessly", "Premium positioning", "moody", "punchy", "styles"]) expect(out).not.toContain(legacy);
    expect(formatBusinessContext({ ...kit, assets: [] }, facts)).not.toContain("Logo:");
  });

  it("renders nothing without a kit", () => {
    expect(formatBusinessContext(null)).toBeNull();
  });
});
