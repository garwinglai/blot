/**
 * Every ad is handed a way to divide its frame, and no two running ads get the same one.
 *
 * ⚠️ THE ART DIRECTOR HAD NO COMPOSITION VOCABULARY AT ALL. It was given shot REGISTERS
 * (what is depicted — "one card, close up", "the workflow") and the Reels safe bands, and
 * nothing anywhere said how the frame gets split between picture and type. So the layout
 * was improvised per ad. Live 2026-09-23, the two-ad default came back as:
 *   ad 0 — "Deep muted violet field, edge to edge, flat and graphic, no texture", a headline
 *          on a colour, no picture in it at all
 *   ad 1 — "a square frame split cleanly into two halves by a hard vertical edge" whose
 *          whole visual argument was "two small ad thumbnail rectangles"
 * A top-and-bottom split, a banner over a picture, a full bleed: none had ever appeared in
 * any ad, because nothing had ever offered one.
 *
 * ⚠️ AND THE MENU ALONE WOULD NOT HAVE FIXED IT. `registerForAdIndex` exists because a
 * free choice over a list converges — four ads for one product "converged on whichever
 * register read most obvious and came back as four versions of the same shot". A menu the
 * model picks from freely is a menu it picks the first item from twice.
 */
import { describe, it, expect } from "vitest";
import { FRAME_DIVISIONS, divisionForAdIndex } from "../frameworks";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";

const base = {
  product: { title: "Blot", price_cents: 5900 },
  business: { name: "Blot", industry: "software" },
  angle: { angle: "You can't tell where the money went", angle_strategy: "pain", awareness: "problem_aware" },
};

describe("the shapes that were missing from every ad", () => {
  const menu = FRAME_DIVISIONS.join(" | ").toLowerCase();

  it("offers a horizontal split and a banner, which the owner had never once seen", () => {
    expect(menu).toMatch(/top half/);
    expect(menu).toMatch(/band of brand colour across the top/);
    expect(menu).toMatch(/full bleed/);
  });

  /** Every one of them gives the picture room. A flat colour field is not on the menu. */
  it("has no division that is type alone", () => {
    for (const division of FRAME_DIVISIONS) expect(division, division).toMatch(/picture/i);
  });
});

describe("the division is assigned, not chosen off a list", () => {
  it("gives the two-ad default two different frames", () => {
    expect(divisionForAdIndex(0)).not.toBe(divisionForAdIndex(1));
  });

  it("gets through a whole menu before it repeats", () => {
    const run = FRAME_DIVISIONS.map((_, i) => divisionForAdIndex(i));
    expect(new Set(run).size).toBe(FRAME_DIVISIONS.length);
    expect(divisionForAdIndex(FRAME_DIVISIONS.length)).toBe(divisionForAdIndex(0));
  });

  /** A regenerated ad can arrive with anything for an index; none of it may return undefined. */
  it("always lands on a real division", () => {
    for (const i of [0, 7, -3, 1.5, null, undefined, NaN, "2"]) {
      expect(FRAME_DIVISIONS, String(i)).toContain(divisionForAdIndex(i));
    }
  });
});

describe("what the art director is actually told", () => {
  it("prints the menu and the one this ad starts from", () => {
    const out = buildArtDirectorPrompt({ ...base, assignedDivision: FRAME_DIVISIONS[1] });
    for (const division of FRAME_DIVISIONS) expect(out).toContain(division);
    expect(out).toContain(`Start from this one: ${FRAME_DIVISIONS[1]}`);
  });

  /**
   * ⚠️ THE PICTURE IS NOT A DETAIL. The half-frame of "two small ad thumbnail rectangles"
   * was too small to read at feed size, which makes it decoration rather than the argument.
   */
  it("says the picture fills whatever room the division gives it", () => {
    expect(buildArtDirectorPrompt(base)).toMatch(/the picture FILLS it/);
    expect(buildArtDirectorPrompt(base)).toMatch(/a detail cannot carry an ad/i);
  });

  it("still offers the menu when no division was assigned", () => {
    const out = buildArtDirectorPrompt(base);
    expect(out).toContain(FRAME_DIVISIONS[0]);
    expect(out).not.toContain("Start from this one:");
  });
});
