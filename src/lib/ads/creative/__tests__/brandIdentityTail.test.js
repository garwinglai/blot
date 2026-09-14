/**
 * The ad that invented its own logo.
 *
 * ⚠️ When an art-direction call fails, the ad falls through to
 * `buildAdInstruction` — a template that takes no brand argument, so no
 * palette, no logo instruction, no advertiser's-own rule. The logo image is
 * still attached downstream (BRAND_BEARING_INTENTS), so the model is handed a
 * mark with nothing said about it and draws its own, in the wrong colors.
 */

import { describe, it, expect } from "vitest";
import { brandIdentityTail, FRAME_EXCLUSIONS } from "../brandIdentityTail";

const BLOT = { colors: { primary: [{ hex: "#795DA5" }], secondary: [{ hex: "#F4A798" }] } };

describe("the palette the ad is allowed to use", () => {
  it("names the advertiser's own colours", () => {
    const tail = brandIdentityTail({ brand: BLOT });
    expect(tail).toContain("#795DA5");
    expect(tail).toContain("#F4A798");
  });

  it("says nothing about colour when the brand has none on file", () => {
    const tail = brandIdentityTail({ brand: null });
    expect(tail).not.toMatch(/#[0-9A-Fa-f]{6}/);
    // ⚠️ But the identity rule still ships. A brand with no palette can still
    // have its mark forged, which is the worse of the two failures.
    expect(tail).toContain(FRAME_EXCLUSIONS);
  });
});

describe("the logo", () => {
  // ⚠️ The image is attached and must be explained, or the model invents its own mark.
  it("tells the model what the attached logo image is", () => {
    const tail = brandIdentityTail({ brand: BLOT, hasLogo: true });
    expect(tail).toMatch(/LAST image provided is this advertiser's own logo/);
    expect(tail).toMatch(/reproduce it exactly as given/i);
  });

  it("forbids drawing any other mark", () => {
    expect(brandIdentityTail({ brand: BLOT, hasLogo: true }))
      .toMatch(/draw no other mark/i);
  });

  it("stays silent about a logo that is not being attached", () => {
    const tail = brandIdentityTail({ brand: BLOT, hasLogo: false });
    expect(tail).not.toMatch(/LAST image provided/);
  });
});

describe("what is always true", () => {
  it("states whose marks may appear, on every variant", () => {
    for (const args of [{}, { brand: BLOT }, { brand: BLOT, hasLogo: true }, { hasLogo: true }]) {
      expect(brandIdentityTail(args)).toContain(FRAME_EXCLUSIONS);
    }
  });

  it("never returns an empty string, whatever it is given", () => {
    expect(brandIdentityTail().trim().length).toBeGreaterThan(0);
    expect(brandIdentityTail({ brand: { colors: null } }).trim().length).toBeGreaterThan(0);
  });
});
