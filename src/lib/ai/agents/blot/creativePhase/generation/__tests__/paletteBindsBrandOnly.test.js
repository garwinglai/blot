/**
 * The palette owns the brand, not the whole picture.
 *
 * ⚠️ WHAT WAS WRONG, AND WHY IT LOOKED RIGHT. The rule bound "EVERY coloured
 * element you draw" and exempted only the PHOTOGRAPHED world — a wall, a desk,
 * daylight, concrete. That is a sound split for a business with something to
 * photograph, and it does nothing at all for one without. A SaaS ad has no wall
 * and no desk: big type, an interface panel, a before/after are all DRAWN, so the
 * exemption never applied and two colours had to cover every pixel.
 *
 * Measured 2026-08-17 across six Blot ads on a kit of #2A2A2E and #795DA5: five
 * came back charcoal-and-violet and nothing else. The sixth had life, and only
 * because it happened to be photographic — paper, concrete, raking light.
 *
 * The brand kit stores exactly two colours by design (primary + secondary), so
 * "every drawn element" plus "two colours" is a washed-out ad rather than a
 * consistent one. Real brand guidelines never worked that way: they own the type,
 * the marks and the buttons, and leave the art direction free.
 */

import { describe, it, expect } from "vitest";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";

const BRAND = {
  colors: [{ hex: "#2A2A2E" }, { hex: "#795DA5" }],
  fonts: ["Inter"],
};

const promptFor = (industry, description = "") =>
  buildArtDirectorPrompt({
    business: { name: "Blot", industry, description },
    angle: { label: "Automation" },
    headline: "Meta ads on autopilot",
    brand: BRAND,
    hasProductPhoto: false,
  });

const SAAS = () => promptFor("Technology & SaaS", "AI media buyer platform for Meta ads");
const ECOM = () => promptFor("Home goods", "washable pet mats sold online");

describe("what the palette still owns", () => {
  // ⚠️ THE ENUMERATION IS THE PROTECTION. A four-item version ("banner, block,
  // sticker, badge, button") was true and too short, and every ad found a fifth
  // thing and called it scene. Losing this list would hand the marks and buttons to
  // the free half, which is the off-brand drift the whole block exists to stop.
  it("still names every element class that used to come back off-brand", () => {
    const out = SAAS();
    // ⚠️ "buttons and CTAs" became "the controls inside an interface the ad depicts" —
    // the lock still has to reach a screenshot's own chrome, but naming an ad-level
    // button here read as permission to draw one, which Meta prohibits.
    for (const el of [
      "headline plates", "badges", "callouts", "controls inside an interface the ad depicts", "the logo",
    ]) {
      expect(out).toContain(el);
    }
  });

  /**
   * ⚠️ AND STATE IS DELIBERATELY NOT ON THAT LIST, since 2026-08-19. Progress bars,
   * status pills and interface chrome were brand-carrying, so an ad reading "Budget
   * Efficiency: Low" drew the pill in brand lavender and the bar in brand violet — a
   * warning with no warning in it, on an ad whose whole argument is that something is
   * wrong. Semantic colour is separate from brand colour in every real design system.
   */
  it("no longer claims the things that report a condition", () => {
    const out = SAAS();
    expect(out).toMatch(/STATE IS THE EXCEPTION/);
    expect(out).toMatch(/colour that condition already MEANS/);
  });

  // ⚠️ AND IT NAMES NO HUE WHILE DOING IT. This file's own scar: a rule that names
  // colours gets them drawn somewhere else in the frame.
  it("grants the exception without naming a single colour", () => {
    const out = SAAS();
    for (const summoned of [/\bamber\b/i, /\bgreen\b/i, /\bred\b/i, /\bnavy\b/i, /\bteal\b/i]) {
      expect(out).not.toMatch(summoned);
    }
  });

  it("still demands the exact hexes, not an approximation", () => {
    const out = SAAS();
    expect(out).toContain("#2A2A2E");
    expect(out).toContain("#795DA5");
    expect(out).toMatch(/exact value rather than an approximation/i);
  });
});

describe("what the art director may now choose", () => {
  it("hands grounds, surfaces, depth and texture to the model", () => {
    const out = SAAS();
    expect(out).toMatch(/ground the ad sits on/i);
    for (const word of ["surfaces", "depth", "texture", "supporting tones"]) {
      expect(out.toLowerCase()).toContain(word);
    }
  });

  // ⚠️ THE SENTENCE THAT CAUSED IT. "Contrast comes from how these colours are
  // PAIRED, never from introducing a new one" is sound when the palette owns the
  // frame and impossible when the palette is two mid-tones — it forced every ad
  // back into the same pair. The OUTCOME it protected is kept below.
  it("no longer forces contrast to come only from the two brand colours", () => {
    expect(SAAS()).not.toMatch(/never from introducing a new one/i);
  });

  it("keeps the outcomes that rule was really protecting", () => {
    const out = SAAS();
    expect(out).toMatch(/thumbnail size/i);
    expect(out).toMatch(/should not open on the same field/i);
  });

  // The freedom is bounded, or it becomes the invented-palette failure that the
  // original rule was written for: a grey-and-lilac kit whose ads came back
  // electric blue, electric blue and teal.
  it("keeps the supporting tones from becoming a second accent", () => {
    expect(SAAS()).toMatch(/never compete with the accent or stand in as a second one/i);
  });
});

describe("gradients on GROUNDS are software-only", () => {
  // ⚠️ ASSERT THE RULE, NOT THE WORD. "gradient scrim" is a long-standing TEXT
  // treatment — a soft wash under type so it stays readable over a photo — and it
  // is offered to every business type. Matching on /gradient/ alone tests that
  // unrelated line and passes or fails for the wrong reason.
  const GROUND_RULE = /Grounds and surfaces may carry a gradient/i;

  it("offers the ground rule to a SaaS advertiser", () => {
    const out = SAAS();
    expect(out).toMatch(GROUND_RULE);
    // Type stays flat — the line between depth and the decoration the house rules
    // ban, and what keeps the brand exact at thumbnail size.
    expect(out).toMatch(/Type, plates, interface controls and marks stay flat/i);
  });

  it("keeps the gradient inside the brand's own range", () => {
    expect(SAAS()).toMatch(/stays within this brand's colours/i);
  });

  it("never offers the ground rule to a business with something to photograph", () => {
    expect(ECOM()).not.toMatch(GROUND_RULE);
  });
});
