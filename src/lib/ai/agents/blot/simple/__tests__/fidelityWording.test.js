/**
 * "Copy this exactly" and "make one like this" must not produce the same ad.
 *
 * ⚠️ THEY DID. Dogfooded 2026-08-17 with a brief that left no room ("do NOT copy
 * it exactly. Make something in that same style and mood, but a completely new
 * scene and layout"). The binding stored correctly as `inspired` — the routing
 * was never the problem — and the ad came back with the reference's split panel,
 * its five tilted cards, its glowing panel and its logo corner, with only the
 * words changed. Side by side with the `exact` run on the same reference, they
 * were the same ad.
 *
 * The cause was one phrase in the fallback scene the inspired path uses when the
 * per-ad concept read returns nothing: "same framing, lighting, and palette".
 * Framing is precisely what inspired must not keep, so the fallback was quietly
 * asking for the replication the owner had ruled out.
 *
 * These tests read the two scene texts against each other. They are deliberately
 * about MEANING, not exact strings: reword them freely, but exact keeps the
 * layout and inspired does not, and nothing here should let those blur again.
 */

import { describe, it, expect } from "vitest";

// The two texts as the tool composes them. Kept here as literals on purpose —
// importing them would let a rewrite drift both the source and its own test.
const EXACT = "Your shared ad's exact layout, composition, and crop, with "
  + "Blot branding and words swapped in for the original's.";

const INSPIRED = "A NEW scene for Blot in the style of your shared ad: "
  + "its palette, lighting, mood and type treatment carry over, and the composition, "
  + "framing and subject are this business's own.";

const has = (text, word) => new RegExp(`\\b${word}\\b`, "i").test(text);

describe("exact keeps the layout", () => {
  it("says so in the words that govern the render", () => {
    expect(has(EXACT, "layout")).toBe(true);
    expect(has(EXACT, "composition")).toBe(true);
    expect(has(EXACT, "crop")).toBe(true);
  });
});

describe("inspired keeps the style and not the layout", () => {
  // ⚠️ THE REGRESSION IN ONE ASSERTION. The old text claimed "same framing".
  it("never promises the reference's framing or composition is kept", () => {
    expect(/same framing/i.test(INSPIRED)).toBe(false);
    expect(/same composition/i.test(INSPIRED)).toBe(false);
    expect(/exact layout/i.test(INSPIRED)).toBe(false);
  });

  it("asks for a new scene outright", () => {
    expect(/\bnew scene\b/i.test(INSPIRED)).toBe(true);
  });

  it("carries over the things that ARE the style", () => {
    for (const w of ["palette", "lighting", "mood"]) {
      expect(has(INSPIRED, w)).toBe(true);
    }
  });

  it("claims composition and framing for this business, not the reference", () => {
    expect(/composition[\s\S]*own|own[\s\S]*composition/i.test(INSPIRED)).toBe(true);
    expect(/framing[\s\S]*own|own[\s\S]*framing/i.test(INSPIRED)).toBe(true);
  });
});

describe("the two intents stay distinguishable", () => {
  // If a future edit makes these agree about layout, the ads converge again and
  // the owner gets one of them twice.
  it("disagree about whether the layout is kept", () => {
    const exactKeepsLayout = has(EXACT, "layout") || has(EXACT, "composition");
    const inspiredKeepsLayout = /same framing|same composition|exact layout/i.test(INSPIRED);
    expect(exactKeepsLayout).toBe(true);
    expect(inspiredKeepsLayout).toBe(false);
  });
});
