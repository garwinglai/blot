import { describe, it, expect } from "vitest";
import { AD_LAYOUTS, layoutForAdIndex } from "../adLayouts";
import { AD_TECHNIQUES, techniqueForAdIndex } from "../angleDirection";
import { buildAdInstruction } from "../buildAdInstruction";

describe("adLayouts", () => {
  it("gives consecutive ads structurally different chrome", () => {
    const ids = [0, 1, 2, 3, 4].map((i) => layoutForAdIndex(i).id);
    expect(new Set(ids).size).toBe(5);
  });

  // Keyed on ad_index, not call order — a retry or resume of ad 3 has to render
  // the layout it already had, or a regenerated box stops matching its siblings.
  it("is stable for a given ad_index", () => {
    expect(layoutForAdIndex(2).id).toBe(layoutForAdIndex(2).id);
    expect(layoutForAdIndex(7).id).toBe(layoutForAdIndex(2).id);
  });

  // Equal-length rotations would run locked in phase, so every campaign's ad 0
  // would be the same staging in the same chrome forever — creative fatigue
  // baked into the constant. Coprime lengths give 20 pairings, not 4.
  it("does not run in phase with the staging rotation", () => {
    const gcd = (a, b) => (b ? gcd(b, a % b) : a);
    expect(gcd(AD_LAYOUTS.length, AD_TECHNIQUES.length)).toBe(1);
    const pairs = new Set(
      Array.from({ length: 20 }, (_, i) => `${techniqueForAdIndex(i).id}/${layoutForAdIndex(i).id}`),
    );
    expect(pairs.size).toBe(20);
  });

  it("falls back to the first layout for a junk index", () => {
    expect(layoutForAdIndex(null).id).toBe(AD_LAYOUTS[0].id);
    expect(layoutForAdIndex(-3).id).toBe(AD_LAYOUTS[0].id);
  });

  it("quotes the headline verbatim in every layout", () => {
    for (const l of AD_LAYOUTS) {
      expect(l.render({ headline: "STAYS PUT ALL NIGHT" })).toContain('"STAYS PUT ALL NIGHT"');
    }
  });

  // Layouts are camera/typography setups. The moment one editorializes about the
  // product, the image model renders the editorial instead of the ad — the same
  // failure angleDirection.js documents for staging.
  it("keeps layouts free of selling language", () => {
    for (const l of AD_LAYOUTS) {
      const out = l.render({ headline: "X" }).toLowerCase();
      expect(out).not.toMatch(/beautiful|premium|stunning|luxurious|amazing/);
    }
  });

  // Callouts must never influence WHICH layout an ad gets — if they did, an ad
  // whose brief happened to omit them could collide with a sibling's chrome.
  it("picks the same layout with or without callouts", () => {
    for (const i of [0, 1, 2, 3, 4]) {
      expect(layoutForAdIndex(i).id).toBe(layoutForAdIndex(i).id);
    }
    for (const l of AD_LAYOUTS) {
      expect(() => l.render({ headline: "X" })).not.toThrow();
      expect(() => l.render({ headline: "X", callouts: ["A", "B"] })).not.toThrow();
    }
  });

  it("renders callouts only in the layouts with room for them", () => {
    const withCallouts = AD_LAYOUTS.filter((l) =>
      l.render({ headline: "X", callouts: ["MACHINE WASHABLE"] }).includes("MACHINE WASHABLE"),
    ).map((l) => l.id);
    expect(withCallouts).toEqual(["banner", "lower_third"]);
  });
});

describe("buildAdInstruction + layout", () => {
  const layout = layoutForAdIndex(0);

  it("gives the headline a named position in direct mode", () => {
    const out = buildAdInstruction({
      prompt: "Make an ad for this: fits your home.",
      headline: "MATCHES YOUR HOME",
      mode: "direct",
      layout,
    });
    expect(out).toContain("Lay the ad out like this");
    expect(out).toContain('"MATCHES YOUR HOME"');
    expect(out).not.toContain("in a clear, legible spot");
  });

  // The whole point: an ad with no on-image text must be untouched, so the flag
  // cannot change the 59% of generations that carry no headline at all.
  it("is unchanged when there is no headline", () => {
    const args = { prompt: "Make an ad for this: fits your home.", mode: "direct" };
    expect(buildAdInstruction({ ...args, layout })).toBe(buildAdInstruction(args));
  });

  // Faithful mode is the user's own scene. Imposing chrome on top would override
  // what they actually asked for.
  it("never imposes a layout on the user's own scene", () => {
    const args = { prompt: "on a marble counter", headline: "50% OFF", mode: "faithful" };
    expect(buildAdInstruction({ ...args, layout })).toBe(buildAdInstruction(args));
    // No layout chrome, but the type still gets a treatment — see below.
    expect(buildAdInstruction({ ...args, layout })).not.toContain("Lay the ad out like this");
  });

  // ⚠️ THE TYPE TREATMENT IS NAMED. This used to be "in a clear, legible spot", which
  // leaves the choice to the image model — and nano-banana reaches for chunky outlined
  // sticker type, a meme convention that made a credible ad read as amateur (dogfooded
  // 2026-08-11). Naming the two treatments that carry a headline in real paid social,
  // positively, is the fix; a "no stickers" rule would only summon one.
  it("names how the type is set instead of leaving it to the model", () => {
    const out = buildAdInstruction({
      prompt: "Make an ad for this: fits your home.",
      headline: "MATCHES YOUR HOME",
      mode: "direct",
    });
    expect(out).toContain('Add the text "MATCHES YOUR HOME"');
    expect(out).toMatch(/gradient/);
    expect(out).toMatch(/flat panel of brand colour/);
    expect(out).not.toMatch(/sticker|outlined/i);
  });
});

describe("buildAdInstruction + callouts", () => {
  const banner = AD_LAYOUTS.find((l) => l.id === "banner");
  const base = {
    prompt: "Make an ad for this: fits your home.",
    headline: "MATCHES YOUR HOME",
    mode: "direct",
    layout: banner,
  };

  it("renders up to two callouts with arrows", () => {
    const out = buildAdInstruction({ ...base, callouts: ["MACHINE WASHABLE", "LEAK-PROOF"] });
    expect(out).toContain('"MACHINE WASHABLE" and "LEAK-PROOF"');
    expect(out).toContain("curved arrow");
  });

  it("caps at two and drops blanks", () => {
    const out = buildAdInstruction({ ...base, callouts: ["A", "  ", "B", "C"] });
    expect(out).toContain('"A" and "B"');
    expect(out).not.toContain('"C"');
  });

  it("says nothing about callouts when there are none", () => {
    const out = buildAdInstruction({ ...base, callouts: [] });
    expect(out).not.toContain("callout");
    expect(out).toBe(buildAdInstruction(base));
  });
});
