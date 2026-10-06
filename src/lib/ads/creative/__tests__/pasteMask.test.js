/**
 * The brush's promise: only the edit you pointed at comes back, blended in with
 * no seam, and every other pixel is the original's. These build tiny synthetic
 * pictures where we know exactly what the "model" changed.
 */
import { describe, it, expect } from "vitest";
import { buildPasteRegion, seamlessPaste, growFrom } from "../pasteMask";

const W = 200;
const H = 200;
const C = 3;

const blank = (v = 30) => new Uint8Array(W * H * C).fill(v);
const paint = (buf, [x0, y0, x1, y1], v = 220) => {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < C; c++) buf[(y * W + x) * C + c] = v;
  return buf;
};
const markOf = ([x0, y0, x1, y1]) => {
  const m = new Uint8Array(W * H);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * W + x] = 1;
  return m;
};
const at = (m, x, y) => m[y * W + x];
const px = (buf, x, y) => buf[(y * W + x) * C];
const region = (orig, result, mark) => buildPasteRegion({ orig, result, mark, width: W, height: H, channels: C }).region;

describe("buildPasteRegion", () => {
  it("takes a change inside the mark", () => {
    expect(at(region(blank(), paint(blank(), [90, 90, 110, 110]), markOf([85, 85, 115, 115])), 100, 100)).toBe(1);
  });

  it("takes the WHOLE change when it spills past the mark, like a removed button", () => {
    // Real proportions: a button is a wide, short strip, a minority of the
    // drift window, so it reads as an edit and not as drift.
    const r = region(blank(), paint(blank(), [65, 100, 135, 108]), markOf([88, 100, 112, 108]));
    expect(at(r, 67, 104)).toBe(1);
    expect(at(r, 133, 104)).toBe(1);
  });

  it("sees a subtle change, like a light-grey button turning white", () => {
    const orig = paint(blank(255), [65, 100, 135, 108], 237);
    const r = region(orig, blank(255), markOf([88, 100, 112, 108]));
    expect(at(r, 67, 104)).toBe(1);
  });

  it("drops a change that doesn't touch the mark, like a redrawn headline", () => {
    const r = region(blank(), paint(paint(blank(), [90, 150, 110, 170]), [20, 10, 180, 40]), markOf([85, 145, 115, 175]));
    expect(at(r, 100, 25)).toBe(0);
    expect(at(r, 100, 160)).toBe(1);
  });

  it("doesn't spread through a band the model recoloured", () => {
    // The model recoloured a full-width band the mark sits in: that's drift, not the edit.
    const r = region(blank(), paint(blank(), [0, 0, W, 40]), markOf([95, 15, 105, 25]));
    expect(at(r, 100, 20)).toBe(1);
    expect(at(r, 5, 20)).toBe(0);
    expect(at(r, 195, 20)).toBe(0);
  });

  it("still finds a removed label inside a recoloured band", () => {
    // Label (bright) removed AND band drifted: the label spot is the edit.
    const orig = paint(blank(30), [80, 15, 120, 25], 220);
    const result = blank(90);
    const r = region(orig, result, markOf([95, 17, 105, 23]));
    expect(at(r, 82, 20)).toBe(1);
    expect(at(r, 5, 20)).toBe(0);
  });

  it("takes an edit the model put next to the mark instead of on it", () => {
    // New text landed a little above the dab, not touching it.
    const r = region(blank(), paint(blank(), [60, 120, 110, 128]), markOf([100, 150, 108, 158]));
    expect(at(r, 62, 124)).toBe(1);
  });

  it("prefers the change nearest the mark over a redrawn word further off", () => {
    // New text just below the dab; a redrawn line of text further up, both in the zone.
    const result = paint(paint(blank(), [70, 150, 120, 158]), [20, 60, 180, 68]);
    const r = region(blank(), result, markOf([90, 130, 98, 138]));
    expect(at(r, 72, 154)).toBe(1);
    expect(at(r, 100, 64)).toBe(0);
  });

  it("ignores thin redraw lines even when they run into the mark", () => {
    const r = region(blank(), paint(blank(), [0, 50, W, 51]), markOf([95, 45, 105, 55]));
    expect(at(r, 10, 50)).toBe(0);
    expect(at(r, 190, 50)).toBe(0);
  });

  it("always includes what they painted, even where the model changed nothing", () => {
    expect(at(region(blank(), blank(), markOf([60, 60, 70, 70])), 65, 65)).toBe(1);
  });
});

describe("seamlessPaste", () => {
  it("keeps the original's exact bytes outside the region", () => {
    const orig = paint(blank(), [0, 0, 50, 50], 77);
    const r = markOf([100, 100, 120, 120]);
    const out = seamlessPaste(orig, blank(200), r, W, H, C);
    expect(px(out, 10, 10)).toBe(77);
    expect(px(out, 150, 150)).toBe(30);
  });

  it("pins a colour-drifted result to the original, so a drifted band stays its colour", () => {
    // The model removed a bright label AND brightened the whole band by 60.
    const orig = paint(blank(30), [90, 90, 110, 110], 220);
    const result = blank(90);
    const r = markOf([80, 80, 120, 120]);
    const out = seamlessPaste(orig, result, r, W, H, C);
    // The label is gone and the inside matches the surrounding original (30), not the drift (90).
    expect(Math.abs(px(out, 100, 100) - 30)).toBeLessThan(3);
  });

  it("keeps the result's shapes inside, like a recoloured button", () => {
    const orig = paint(blank(30), [90, 90, 110, 110], 200);
    const result = paint(blank(30), [90, 90, 110, 110], 60);
    const out = seamlessPaste(orig, result, markOf([80, 80, 120, 120]), W, H, C);
    expect(Math.abs(px(out, 100, 100) - 60)).toBeLessThan(3);
  });
});

describe("growFrom", () => {
  it("stops at an untouched gap", () => {
    const seed = markOf([0, 0, 2, 2]);
    const change = markOf([0, 0, 5, 5]);
    for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) change[y * W + x] = 1;
    const out = growFrom(seed, change, W, H);
    expect(out[4 * W + 4]).toBe(1);
    expect(out[15 * W + 15]).toBe(0);
  });
});
