/**
 * The brand kit stores colours and fonts in more than one shape, and every
 * consumer that wanted them either rewrote the flattener or gave up and
 * hardcoded a default. The canvas editor gave up: black Inter, and a swatch row
 * of Tailwind red/blue/green, on ads generated in the brand's own palette.
 */

import { describe, it, expect } from "vitest";
import { brandColors, brandFonts, brandInk } from "../brandStyle";

describe("brandColors", () => {
  it("reads a flat array of hex strings", () => {
    expect(brandColors(["#BF605B", "#EFE3D6"])).toEqual(["#bf605b", "#efe3d6"]);
  });

  it("reads the grouped scraper shape", () => {
    expect(brandColors({ primary: [{ hex: "#BF605B" }], secondary: [{ hex: "#EFE3D6" }] }))
      .toEqual(["#bf605b", "#efe3d6"]);
  });

  it("adds the missing hash so a swatch actually renders", () => {
    expect(brandColors(["BF605B"])).toEqual(["#bf605b"]);
  });

  it("drops values that are not colours", () => {
    expect(brandColors(["#BF605B", "rust", "", null, 42])).toEqual(["#bf605b"]);
  });

  it("dedupes case-insensitively, keeping brand order", () => {
    expect(brandColors(["#BF605B", "#bf605b", "#EFE3D6"])).toEqual(["#bf605b", "#efe3d6"]);
  });

  it("returns an empty list for a brand with nothing on file", () => {
    expect(brandColors(null)).toEqual([]);
    expect(brandColors([])).toEqual([]);
  });
});

describe("brandFonts", () => {
  it("reads plain strings and the object shapes", () => {
    expect(brandFonts(["Söhne", { family: "Canela" }, { name: "Inter" }, { font_family: "GT America" }]))
      .toEqual(["Söhne", "Canela", "Inter", "GT America"]);
  });

  it("ignores entries with no usable name", () => {
    expect(brandFonts([{ weight: 700 }, null, ""])).toEqual([]);
  });
});

describe("brandInk", () => {
  it("picks the darkest colour, so type on a light image stays readable", () => {
    expect(brandInk(["#EFE3D6", "#BF605B", "#2B2118"])).toBe("#2b2118");
  });

  it("returns null when the whole palette is pale", () => {
    // Cream type on an unknown photo is worse than the safe default.
    expect(brandInk(["#EFE3D6", "#FFFFFF", "#F5F0E8"])).toBeNull();
  });

  it("returns null for a brand with no colours rather than inventing one", () => {
    expect(brandInk([])).toBeNull();
    expect(brandInk(null)).toBeNull();
  });

  it("handles 3-digit hex", () => {
    expect(brandInk(["#111", "#eee"])).toBe("#111");
  });
});
