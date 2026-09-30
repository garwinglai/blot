import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { inspectRender } from "../inspectRender";

const W = 200;
const H = 250;
/** A frame whose top holds some "content" (a noisy block) and whose rest is whatever `rest` is. */
async function frame({ fillBottom = false, logo = null } = {}) {
  const noise = await sharp({ create: { width: W, height: 80, channels: 3, background: "#222", noise: { type: "gaussian", mean: 128, sigma: 60 } } }).png().toBuffer();
  const layers = [{ input: noise, left: 0, top: 0 }];
  if (fillBottom) layers.push({ input: noise, left: 0, top: H - 80 });
  if (logo) layers.push({ input: await sharp({ create: { width: 40, height: 20, channels: 3, background: logo } }).png().toBuffer(), left: 150, top: 110 });
  return sharp({ create: { width: W, height: H, channels: 3, background: "#ffffff" } }).composite(layers).png().toBuffer();
}

describe("inspectRender", () => {
  it("names an empty bottom band, and passes a composed frame", async () => {
    expect(await inspectRender(await frame(), { width: W, height: H })).toEqual([expect.stringContaining("bottom 30% of the frame is empty")]);
    expect(await inspectRender(await frame({ fillBottom: true }), { width: W, height: H })).toEqual([]);
  });

  it("names a logo that vanished into its ground, and passes one that stands out", async () => {
    const rect = { x: 140, y: 100, width: 60, height: 40 };
    const white = await inspectRender(await frame({ fillBottom: true, logo: "#fefefe" }), { width: W, height: H, logoRect: rect });
    expect(white).toEqual([expect.stringContaining("logo is nearly invisible")]);
    const dark = await inspectRender(await frame({ fillBottom: true, logo: "#1a1a1a" }), { width: W, height: H, logoRect: rect });
    expect(dark).toEqual([]);
  });
});
