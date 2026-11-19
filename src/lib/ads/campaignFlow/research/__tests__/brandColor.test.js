import { describe, it, expect } from "vitest";
import { brandPrimary } from "@/lib/brand/brandStyle";
import { buildBrandSection } from "../brandSection";
import { renderClientBlock, renderClientSummary } from "@/lib/ads/campaignFlow/prompt/renderClientBlock";

describe("the brand's color reaches the ad writer", () => {
  it("reads the primary however the kit stored it", () => {
    expect(brandPrimary({ primary: [{ hex: "#7C5CFF" }], secondary: [{ hex: "#111111" }] })).toBe("#7c5cff");
    expect(brandPrimary([{ hex: "#222222" }, { hex: "7c5cff", role: "primary" }])).toBe("#7c5cff");
    expect(brandPrimary(["#abc", "#222"])).toBe("#abc");
    expect(brandPrimary(null)).toBeNull();
    expect(brandPrimary([{ hex: "not a color" }])).toBeNull();
  });

  it("is said in the client block the writer, the judge and the look all read", () => {
    const brand = buildBrandSection({ business_name: "Blot", colors: { primary: [{ hex: "#7c5cff" }] } });
    expect(renderClientBlock({ brand })).toContain("Brand color: #7c5cff");
    expect(renderClientSummary({ brand })).toContain("Brand color: #7c5cff");
  });

  it("says nothing when the kit has no color", () => {
    expect(renderClientBlock({ brand: buildBrandSection({ business_name: "Northgate" }) })).not.toContain("Brand color");
  });
});
