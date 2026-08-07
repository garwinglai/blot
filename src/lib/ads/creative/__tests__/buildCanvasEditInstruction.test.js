/**
 * The canvas AI edit sent the raw prompt straight to Fal, which is right for
 * most of what people type there and wrong for the part where the brand IS the
 * subject: "add a headline that says 50% off" came back in whatever black
 * sans-serif the model liked, on an ad whose every other element was generated
 * in the brand's rust and cream.
 *
 * The rule under test: enrich when the ask is about text or colour, pass
 * through untouched otherwise. Wrapping every edit was never the answer — a
 * palette instruction fights a scene change, which is why the route sent
 * prompts through verbatim in the first place.
 */

import { describe, it, expect } from "vitest";
import { buildCanvasEditInstruction } from "../buildCanvasEditInstruction";

const BRAND = { colors: ["#BF605B", "#EFE3D6"], typography: [{ family: "Canela" }] };
const build = (prompt, brand = BRAND) => buildCanvasEditInstruction({ prompt, brand });

describe("edits that have nothing to do with the brand", () => {
  it("passes a lighting change through untouched", () => {
    expect(build("make brighter")).toBe("make brighter");
  });

  it("passes a scene change through untouched", () => {
    // The exact case the route's own comment warns about: an anchor here fights
    // the swap and muddies the result.
    expect(build("put it on a marble counter")).toBe("put it on a marble counter");
  });

  it("passes an object removal through untouched", () => {
    expect(build("remove the vase")).toBe("remove the vase");
  });
});

describe("edits where the brand is the subject", () => {
  it("attaches the palette and the typeface when adding text", () => {
    const out = build('add a headline that says "50% OFF"');
    expect(out).toContain('add a headline that says "50% OFF"');
    expect(out).toContain("#bf605b");
    expect(out).toContain("Canela");
  });

  it("attaches the palette on a colour ask", () => {
    expect(build("change the colour of the banner")).toContain("#bf605b");
  });

  it("catches the words people actually use", () => {
    for (const p of ["add a caption", "change the font", "make the type bigger",
      "add a CTA button", "put a sticker on it", "write the tagline on it"]) {
      expect(build(p), p).not.toBe(p);
    }
  });

  it("holds text to the same craft floor generated ads get", () => {
    const out = build("add a headline");
    expect(out).toMatch(/large enough to read/);
    expect(out).toMatch(/exactly as written/);
  });

  it("does not add the craft floor to a colour-only ask", () => {
    expect(build("recolour the background")).not.toMatch(/large enough to read/);
  });
});

describe("brands with nothing on file", () => {
  it("still returns the ask, with no empty brand sentence", () => {
    const out = buildCanvasEditInstruction({ prompt: "add a headline", brand: null });
    expect(out).toContain("add a headline");
    expect(out).not.toMatch(/Keep it on brand/);
  });

  it("still applies the text craft floor, which needs no brand", () => {
    expect(buildCanvasEditInstruction({ prompt: "add a headline", brand: null }))
      .toMatch(/large enough to read/);
  });
});

describe("empty input", () => {
  it("returns an empty string rather than a bare brand instruction", () => {
    expect(buildCanvasEditInstruction({ prompt: "  ", brand: BRAND })).toBe("");
    expect(buildCanvasEditInstruction({})).toBe("");
  });
});
