import { describe, it, expect } from "vitest";
import { paletteFromLogoBytes } from "../logoPalette";
import { loadSharp } from "@/services/assets/loadSharp";

/**
 * ⚠️ THESE RUN ON REAL PIXELS, GENERATED HERE. The whole reason this module is
 * arithmetic rather than a vision call is that its answer is checkable, so a
 * test that mocked sharp would be testing nothing worth testing. Each case
 * builds a PNG with sharp, hands it to the reader, and asserts on the hex.
 *
 * ⚠️ AND THEY SKIP THEMSELVES WHEN SHARP CANNOT LOAD. It is a native module; a
 * machine without libvips should report "no image processing here", not a wall
 * of failures in a colour module that behaves correctly there (it returns []).
 */
const sharp = await loadSharp();
const maybe = sharp ? it : it.skip;

/** A `size` square of `bg` with a centred `fg` square covering a ninth of it. */
async function logo({ bg, fg = null, size = 120 }) {
  const base = sharp({
    create: { width: size, height: size, channels: 4, background: bg },
  });
  if (!fg) return base.png().toBuffer();

  const inner = size / 3;
  const mark = await sharp({
    create: { width: inner, height: inner, channels: 4, background: fg },
  }).png().toBuffer();
  return base
    .composite([{ input: mark, top: inner, left: inner }])
    .png()
    .toBuffer();
}

const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };
const BLACK = { r: 0, g: 0, b: 0, alpha: 1 };
const RED = { r: 200, g: 16, b: 46, alpha: 1 };
const BLUE = { r: 20, g: 60, b: 180, alpha: 1 };

describe("paletteFromLogoBytes", () => {
  maybe("reads the one colour out of a mark on white", async () => {
    const colors = await paletteFromLogoBytes(await logo({ bg: WHITE, fg: RED }));
    expect(colors).toHaveLength(1);
    // The average of the bucket, so near the source rather than exactly it.
    expect(colors[0]).toMatch(/^#[0-9A-F]{6}$/);
    const [r, g, b] = colors[0].slice(1).match(/../g).map((h) => parseInt(h, 16));
    expect(Math.abs(r - 200)).toBeLessThan(20);
    expect(Math.abs(g - 16)).toBeLessThan(20);
    expect(Math.abs(b - 46)).toBeLessThan(20);
  });

  maybe("returns nothing for a monochrome wordmark", async () => {
    // ⚠️ THE IMPORTANT CASE. Black on white must yield [] and not "#000000",
    // because the caller falls back to the stylesheet on an empty answer and
    // would otherwise paint every such brand's ads in ink and paper.
    expect(await paletteFromLogoBytes(await logo({ bg: WHITE, fg: BLACK }))).toEqual([]);
  });

  maybe("ignores a transparent background", async () => {
    const bytes = await logo({ bg: { r: 0, g: 0, b: 0, alpha: 0 }, fg: BLUE });
    const colors = await paletteFromLogoBytes(bytes);
    expect(colors).toHaveLength(1);
    const [r, , b] = colors[0].slice(1).match(/../g).map((h) => parseInt(h, 16));
    expect(b).toBeGreaterThan(r);
  });

  maybe("reads two colours when the logo has two, most used first", async () => {
    const colors = await paletteFromLogoBytes(await logo({ bg: RED, fg: BLUE }));
    expect(colors).toHaveLength(2);
    const red = colors[0].slice(1).match(/../g).map((h) => parseInt(h, 16));
    expect(red[0]).toBeGreaterThan(red[2]); // the field, which covers more area
  });

  it("returns [] rather than throwing on junk", async () => {
    expect(await paletteFromLogoBytes(Buffer.from("not an image"))).toEqual([]);
    expect(await paletteFromLogoBytes(Buffer.alloc(0))).toEqual([]);
    expect(await paletteFromLogoBytes(null)).toEqual([]);
  });
});
