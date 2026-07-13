import { describe, it, expect } from "vitest";
import { recommendLeadConversionLocation } from "../recommendLeadConversionLocation";

describe("recommendLeadConversionLocation", () => {
  it("recommends WEBSITE only when there's both a pixel and a landing page", () => {
    const r = recommendLeadConversionLocation({ hasPixel: true, hasLandingPage: true });
    expect(r.location).toBe("WEBSITE");
    expect(r.rationale).toMatch(/own the lead data|retarget/i);
  });

  it("recommends INSTANT_FORM when there's a landing page but no pixel (can't optimize a site form)", () => {
    const r = recommendLeadConversionLocation({ hasPixel: false, hasLandingPage: true });
    expect(r.location).toBe("INSTANT_FORM");
    expect(r.rationale).toMatch(/no pixel|install the pixel/i);
  });

  it("recommends INSTANT_FORM when there's no website at all", () => {
    const r = recommendLeadConversionLocation({ hasPixel: false, hasLandingPage: false });
    expect(r.location).toBe("INSTANT_FORM");
    expect(r.rationale).toMatch(/no website|highest mobile completion/i);
  });

  it("defaults to INSTANT_FORM on empty signals (never throws)", () => {
    expect(recommendLeadConversionLocation().location).toBe("INSTANT_FORM");
  });
});
