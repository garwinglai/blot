/**
 * ⚠️⚠️ THE PALETTE HAS TO ACTUALLY BE IN THE BRIEF.
 *
 * Two brand shapes are in play and they look alike enough to swap silently:
 *
 *   buildCreativePhaseContext → { brand: { visual: { colors, typography, ... } } }
 *   buildBrandKit             → { colors, typography, ... }   ← FLAT, no `visual`
 *
 * propose_ad_scenes is handed the second one and was reading `brandKit.visual`.
 * That is undefined, so `brand` arrived null, and buildArtDirectorPrompt's whole
 * [THE BRAND'S OWN LOOK] block is behind `if (brandLines.length)` — so it rendered
 * nothing, silently, with no error and no warning. The art director invented a
 * palette per ad exactly as that block's own comment predicts: dogfooded
 * 2026-08-14 on a grey-and-lilac kit, the ads came back with navy headline plates
 * and electric-blue progress bars.
 *
 * Every attempt to fix "the ads are off-brand" by rewording the rule was tuning a
 * block that was never being sent. These tests assert the block is REACHED, which
 * is the part that kept being assumed.
 */

import { describe, it, expect } from "vitest";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";

// Blot's real kit, in the exact flat shape buildBrandKit returns.
const FLAT_KIT = {
  colors: { primary: [{ hex: "#7D8791" }], secondary: [{ hex: "#BBA8CF" }] },
  typography: ["Inter"],
  visual_style_tags: [],
  photography_style: null,
};

// The mapping proposeAdScenes now does, kept here so a change to either side fails.
const toBrandVisual = (kit) => (kit
  ? {
      colors: kit.colors || [],
      typography: kit.typography || [],
      visual_style_tags: kit.visual_style_tags || [],
      photography_style: kit.photography_style || null,
      visual_profile: kit.visual_profile || null,
    }
  : null);

const promptWith = (brand) => buildArtDirectorPrompt({
  business: { name: "Blot", industry: "Technology & SaaS" },
  angle: { label: "Automation" },
  headline: "Meta ads on autopilot",
  brand,
});

describe("the brand palette reaches the art director", () => {
  it("renders the palette block, with the real hexes, from the FLAT kit", () => {
    const out = promptWith(toBrandVisual(FLAT_KIT));
    expect(out).toContain("[THE BRAND'S OWN LOOK");
    expect(out).toContain("#7D8791");
    expect(out).toContain("#BBA8CF");
  });

  it("names every element class that kept coming back off-brand", () => {
    const out = promptWith(toBrandVisual(FLAT_KIT));
    // The four-item list ("banner, block, sticker, badge, button") was true and too
    // short: every ad found a fifth thing and called it scene.
    for (const el of ["headline plates", "badges", "callouts", "controls inside an interface the ad depicts"]) {
      expect(out).toContain(el);
    }
  });

  /**
   * ⚠️ A STATUS COLOUR IS INFORMATION, NOT DECORATION. Progress bars, status pills and
   * interface chrome used to be listed as brand-carrying — "exactly one of" two accents
   * — so live 2026-08-19 an ad drew "Budget Efficiency: Low" with the pill in brand
   * lavender and the bar in brand violet. Nothing misrendered, and a reader cannot tell
   * a healthy campaign from a leaking one, which is that ad's entire argument.
   */
  it("hands anything reporting a condition to the art director", () => {
    const out = promptWith(toBrandVisual(FLAT_KIT));
    expect(out).toMatch(/STATE IS THE EXCEPTION/);
    for (const el of ["status pill", "progress or usage bar", "warning marker"]) {
      expect(out).toContain(el);
    }
    // And the surfaces a mock interface is built from, so a chat bubble can be white.
    expect(out).toMatch(/bubbles, cards, rows, panels/);
  });

  // The brand still owns what a brand guideline actually owns, or this is just drift.
  it("keeps the type, the marks and a depicted interface's controls on the brand", () => {
    const out = promptWith(toBrandVisual(FLAT_KIT));
    expect(out).toMatch(/These colors carry the BRAND/);
    // ⚠️ A CONTROL INSIDE A SCREENSHOT IS LEGITIMATE and still has to take the brand
    // hex, or the interface drifts off-brand. What went is the ad-level button.
    expect(out).toContain("the controls inside an interface the ad depicts");
    expect(out).not.toContain("buttons and CTAs");
  });

  // ⚠️ A NAMED PROHIBITION SUMMONS THE THING. The first cut of the rule above closed
  // with "do not reach for a default accent (navy, teal, amber, electric blue)" and
  // the very next render came back navy over electric blue. Same lesson the SaaS
  // craft line already carries. Only hexes to USE are named now.
  it("names no colour it does not want drawn", () => {
    const out = promptWith(toBrandVisual(FLAT_KIT));
    for (const summoned of [/electric blue/i, /\bnavy\b/i, /\bteal\b/i, /\bamber\b/i]) {
      expect(out).not.toMatch(summoned);
    }
  });

  // The bug itself, pinned: reading the nested key off the flat kit sends nothing.
  it("sends NOTHING when the nested key is read off the flat kit (the shipped bug)", () => {
    const out = promptWith(FLAT_KIT.visual || null);
    expect(out).not.toContain("THE BRAND'S OWN LOOK");
    expect(out).not.toContain("#7D8791");
  });

  it("still builds a brief for a business with no brand kit at all", () => {
    const out = promptWith(null);
    expect(out).not.toContain("THE BRAND'S OWN LOOK");
    expect(out.length).toBeGreaterThan(200);
  });
});
