/**
 * Burning text onto a clip. The interesting logic is PLACEMENT, and it is worth testing
 * hard because the failure it prevents was invisible in every other test I wrote: the
 * closing line of a real ad landed across a striped pet pad and a dog, in terracotta, and
 * was the one line nobody could read. Plate-level tests all passed, because each measured
 * the plate and none measured the plate AGAINST THE FOOTAGE.
 */

import { describe, it, expect } from "vitest";
import { createCanvas } from "canvas";
import { choosePlacement, probeClip } from "../burnTextPlates";
import { safeBand, PLATE_WIDTH, PLATE_HEIGHT } from "../textPlate";

/** A frame with a chosen fill in the upper safe third and another in the lower. */
function frameWith({ upper, lower, upperStripes = false, lowerStripes = false }) {
  const c = createCanvas(PLATE_WIDTH, PLATE_HEIGHT);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, PLATE_WIDTH, PLATE_HEIGHT);
  const band = safeBand();
  const third = Math.floor(band.height / 3);
  const paint = (y, fill, stripes) => {
    ctx.fillStyle = fill;
    ctx.fillRect(band.x, y, band.width, third);
    if (!stripes) return;
    // Alternating bands: same average, wildly different variance. This is the pet pad.
    ctx.fillStyle = "#FFFFFF";
    for (let s = 0; s < third; s += 24) ctx.fillRect(band.x, y + s, band.width, 12);
  };
  paint(band.y, upper, upperStripes);
  paint(band.y + band.height - third, lower, lowerStripes);
  return ctx;
}

/**
 * ⚠️ IT USED TO COMPARE EXACTLY TWO BANDS and take the quieter one. Live 2026-08-12 that put
 * "Your dog's pad shouldn't be a biohazard" across the pad and the hand holding it, in
 * terracotta on red-and-white stripes, because BOTH candidates were busy — and choosing the
 * better of two wrong answers is not choosing. It now scans the whole safe area.
 */
describe("finding a calm strip for the words", () => {
  const BLOCK = 220;

  /** A frame that is flat everywhere except one horizontal stripe band. */
  function frameWithBusyStripeAt(y, h) {
    const c = createCanvas(PLATE_WIDTH, PLATE_HEIGHT);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#EDEAE4";
    ctx.fillRect(0, 0, PLATE_WIDTH, PLATE_HEIGHT);
    // Alternating hard stripes: same average as the wall, wildly higher variance.
    for (let s = 0; s < h; s += 24) {
      ctx.fillStyle = s % 48 === 0 ? "#B03A2E" : "#FFFFFF";
      ctx.fillRect(0, y + s, PLATE_WIDTH, 24);
    }
    return ctx;
  }

  it("avoids a busy band in the MIDDLE of the safe area, which two candidates would miss", () => {
    const band = safeBand();
    const busyTop = band.y + Math.round(band.height * 0.35);
    const { topY } = choosePlacement(frameWithBusyStripeAt(busyTop, 400), PLATE_WIDTH, PLATE_HEIGHT, BLOCK);
    // The chosen block must not overlap the stripes.
    const overlaps = topY < busyTop + 400 && topY + BLOCK > busyTop;
    expect(overlaps).toBe(false);
  });

  it("stays inside the safe band", () => {
    const band = safeBand();
    const { topY } = choosePlacement(frameWithBusyStripeAt(band.y, 300), PLATE_WIDTH, PLATE_HEIGHT, BLOCK);
    expect(topY).toBeGreaterThanOrEqual(band.y);
    expect(topY + BLOCK).toBeLessThanOrEqual(band.y + band.height);
  });

  it("asks for light type on dark footage", () => {
    const c = createCanvas(PLATE_WIDTH, PLATE_HEIGHT);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#0E0E0E";
    ctx.fillRect(0, 0, PLATE_WIDTH, PLATE_HEIGHT);
    expect(choosePlacement(ctx, PLATE_WIDTH, PLATE_HEIGHT, BLOCK).dark).toBe(true);
  });

  it("keeps brand type on flat light footage, and asks for no wash", () => {
    const c = createCanvas(PLATE_WIDTH, PLATE_HEIGHT);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#F4F1EC";
    ctx.fillRect(0, 0, PLATE_WIDTH, PLATE_HEIGHT);
    const out = choosePlacement(ctx, PLATE_WIDTH, PLATE_HEIGHT, BLOCK);
    expect(out.dark).toBe(false);
    expect(out.scrim).toBe(false);
  });

  // ⚠️ The case that has no good answer: busy EVERYWHERE. Then the words need help, and a
  // wash behind them is the difference between deliberate and broken.
  it("asks for a wash when every strip is busy", () => {
    const c = createCanvas(PLATE_WIDTH, PLATE_HEIGHT);
    const ctx = c.getContext("2d");
    for (let y = 0; y < PLATE_HEIGHT; y += 24) {
      ctx.fillStyle = (y / 24) % 2 === 0 ? "#111111" : "#FFFFFF";
      ctx.fillRect(0, y, PLATE_WIDTH, 24);
    }
    expect(choosePlacement(ctx, PLATE_WIDTH, PLATE_HEIGHT, BLOCK).scrim).toBe(true);
  });

  it("reports the variance it settled for, so a bad frame is diagnosable", () => {
    const out = choosePlacement(frameWithBusyStripeAt(600, 200), PLATE_WIDTH, PLATE_HEIGHT, BLOCK);
    expect(Number.isFinite(out.variance)).toBe(true);
  });

  it("works at a non-standard frame size", () => {
    const c = createCanvas(720, 1280);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#EEE";
    ctx.fillRect(0, 0, 720, 1280);
    const out = choosePlacement(ctx, 720, 1280, 150);
    const band = safeBand(720, 1280);
    expect(out.topY).toBeGreaterThanOrEqual(band.y);
  });
});

describe("probing a clip", () => {
  it("returns null rather than throwing for a file that is not there", async () => {
    const ffmpeg = (await import("ffmpeg-static")).default;
    expect(await probeClip(ffmpeg, "/nope/missing.mp4")).toBeNull();
  });
});
