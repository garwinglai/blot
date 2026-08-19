import { describe, it, expect } from "vitest";
import { splitPalette, hexes } from "../buildArtDirectorPrompt";

// Blot's real kit, before and after the ground was captured.
const ACCENTS_ONLY = { primary: [{ hex: "#F4A798" }], secondary: [{ hex: "#795DA5" }] };
const WITH_GROUND = { ...ACCENTS_ONLY, neutral: [{ hex: "#FFFFFF" }] };

describe("splitPalette", () => {
  /**
   * ⚠️ Live 2026-08-19: two saturated hexes and no ground read as "the brand IS
   * these two colours", so one ad shipped on a full-frame violet field and another
   * edge to edge in salmon. The rule freeing the ground was already in the brief —
   * it had nothing to point at.
   */
  it("keeps the ground out of the accents", () => {
    const out = splitPalette(WITH_GROUND);
    expect(out.accents).toEqual(["#F4A798", "#795DA5"]);
    expect(out.ground).toEqual(["#FFFFFF"]);
  });

  it("reports no ground when the kit records none", () => {
    const out = splitPalette(ACCENTS_ONLY);
    expect(out.accents).toEqual(["#F4A798", "#795DA5"]);
    expect(out.ground).toEqual([]);
  });

  it("reads the role off the entry, which is how normalizeColors stamps it", () => {
    const flat = [
      { hex: "#F4A798", role: "primary" },
      { hex: "#795DA5", role: "secondary" },
      { hex: "#111111", role: "neutral" },
    ];
    expect(splitPalette(flat)).toMatchObject({
      accents: ["#F4A798", "#795DA5"],
      ground: ["#111111"],
    });
  });

  it("takes any of the names a ground goes by", () => {
    for (const role of ["neutral", "ground", "background", "surface"]) {
      expect(splitPalette({ [role]: [{ hex: "#FAFAFA" }] }).ground).toEqual(["#FAFAFA"]);
    }
  });

  it("treats an unrecognised role as an accent rather than dropping it", () => {
    expect(splitPalette({ tertiary: [{ hex: "#123456" }] }).accents).toEqual(["#123456"]);
  });

  it("survives the shapes the kit has been stored in", () => {
    expect(splitPalette(null)).toEqual({ accents: [], ground: [], all: [] });
    expect(splitPalette([]).accents).toEqual([]);
    expect(splitPalette(["#F4A798", "#795DA5"]).accents).toEqual(["#F4A798", "#795DA5"]);
    expect(splitPalette({ primary: [null], secondary: [{ hex: "#795DA5" }] }).accents).toEqual(["#795DA5"]);
  });

  it("de-duplicates a colour filed twice", () => {
    expect(splitPalette({ primary: [{ hex: "#795DA5" }], secondary: [{ hex: "#795DA5" }] }).accents)
      .toEqual(["#795DA5"]);
  });
});

describe("hexes", () => {
  // Kept as the flat view for every caller that only wants "the brand's colours".
  it("still returns one flat list, ground included", () => {
    expect(hexes(WITH_GROUND)).toEqual(["#F4A798", "#795DA5", "#FFFFFF"]);
    expect(hexes(null)).toEqual([]);
  });

  it("caps at four, as it always did", () => {
    const many = ["#111111", "#222222", "#333333", "#444444", "#555555"];
    expect(hexes(many)).toHaveLength(4);
  });
});
