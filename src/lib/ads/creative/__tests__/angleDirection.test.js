import { describe, it, expect } from "vitest";
import { AD_TECHNIQUES, techniqueForAdIndex, buildAngleBrief } from "../angleDirection";

describe("techniqueForAdIndex — diversity by construction", () => {
  it("gives consecutive ads different techniques", () => {
    const ids = [0, 1, 2, 3].map((i) => techniqueForAdIndex(i).id);
    expect(new Set(ids).size).toBe(4);
  });

  // Keying on ad_index (not a counter or a random pick) is what makes a retry
  // re-roll the SAME brief instead of silently changing the ad.
  it("is stable for the same ad across retries", () => {
    expect(techniqueForAdIndex(2).id).toBe(techniqueForAdIndex(2).id);
    expect(techniqueForAdIndex(6).id).toBe(techniqueForAdIndex(2).id);
  });

  it("survives a missing or junk ad index", () => {
    expect(techniqueForAdIndex(undefined).id).toBe(AD_TECHNIQUES[0].id);
    expect(techniqueForAdIndex(-3).id).toBe(AD_TECHNIQUES[0].id);
  });
});

// The whole point of the rewrite: these are camera setups, not arguments. An
// adjective here gets RENDERED — "the messy, wasteful old way" produces a grimy
// competitor product in frame instead of a clean side-by-side.
describe("AD_TECHNIQUES — layout instructions, not selling", () => {
  const LOADED = /\b(worse|worst|messy|wasteful|frustrating|disgusting|ugly|painful|better off|win|dramatiz|beautiful|premium|stunning)\b/i;

  it("carries no judgment words", () => {
    for (const t of AD_TECHNIQUES) {
      expect(t.direction, `${t.id}: ${t.direction}`).not.toMatch(LOADED);
    }
  });

  it("says what goes in the frame", () => {
    expect(AD_TECHNIQUES.find((t) => t.id === "contrast").direction)
      .toMatch(/one side of the frame and this product on the other/i);
  });

  it("stays to one short sentence each", () => {
    for (const t of AD_TECHNIQUES) {
      expect(t.direction.split(" ").length, t.id).toBeLessThanOrEqual(16);
    }
  });
});

describe("buildAngleBrief", () => {
  const angle = {
    label: "One pad beats a year of disposables",
    buyer_reason: "ugly pet gear ruins a nice room and they hate re-buying pads",
  };

  it("names the angle and the layout, and nothing else", () => {
    const brief = buildAngleBrief({ angle, technique: techniqueForAdIndex(0) });
    expect(brief).toBe(
      "Make an ad for this: One pad beats a year of disposables. " +
      "Put what this replaces on one side of the frame and this product on the other.",
    );
  });

  // buyer_reason is written prose. Handed to an image model it gets rendered
  // literally; it belongs in the copy track, which already has it.
  it("leaves the buyer_reason prose out of the image brief", () => {
    const brief = buildAngleBrief({ angle, technique: techniqueForAdIndex(1) });
    expect(brief).not.toContain("ugly pet gear");
  });

  it("stays short — two sentences", () => {
    for (let i = 0; i < 4; i++) {
      const brief = buildAngleBrief({ angle, technique: techniqueForAdIndex(i) });
      expect(brief.split(". ").length).toBe(2);
    }
  });

  it("returns empty when there is no angle to work from", () => {
    expect(buildAngleBrief({ angle: {}, technique: techniqueForAdIndex(0) })).toBe("");
    expect(buildAngleBrief({})).toBe("");
  });
});

// The side-by-side layout only works if something names the other half of the
// frame. The cohort brief pass names it (it can see the product); a missing
// value falls back to generic phrasing rather than blocking the ad.
describe("buildAngleBrief — naming what the product replaces", () => {
  const angle = { label: "One pad beats a year of disposables" };

  it("stages the named alternative when the brief pass supplied one", () => {
    const brief = buildAngleBrief({
      angle,
      technique: techniqueForAdIndex(0),
      replaces: "disposable pee pads",
    });
    expect(brief).toContain("Put disposable pee pads on one side of the frame and this product on the other.");
  });

  it("falls back to the generic phrasing when nothing was named", () => {
    const brief = buildAngleBrief({ angle, technique: techniqueForAdIndex(0), replaces: null });
    expect(brief).toContain("Put what this replaces on one side");
  });

  it("ignores a blank or whitespace value", () => {
    const brief = buildAngleBrief({ angle, technique: techniqueForAdIndex(0), replaces: "   " });
    expect(brief).toContain("Put what this replaces on one side");
  });

  // Only the side-by-side stages an alternative; the other three layouts have
  // no second subject, so the value must not leak into them.
  it("is ignored by the layouts that don't stage an alternative", () => {
    for (const i of [1, 2, 3]) {
      const brief = buildAngleBrief({ angle, technique: techniqueForAdIndex(i), replaces: "disposable pee pads" });
      expect(brief, `technique ${i}`).not.toContain("disposable pee pads");
    }
  });
});
