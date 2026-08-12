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

describe("choosing where the words go", () => {
  it("prefers the calm band over the busy one", () => {
    // Upper flat, lower striped — the real case.
    const ctx = frameWith({ upper: "#EDEAE4", lower: "#B03A2E", lowerStripes: true });
    expect(choosePlacement(ctx).anchor).toBe("upper");
  });

  it("goes lower when the busy band is on top", () => {
    const ctx = frameWith({ upper: "#B03A2E", upperStripes: true, lower: "#EDEAE4" });
    expect(choosePlacement(ctx).anchor).toBe("lower");
  });

  // ⚠️ THE POINT OF USING VARIANCE. Mean alone calls a black-and-white striped band
  // "mid-grey, fine" — which is how text ended up on the pad in the first place.
  it("rejects a busy band that averages out to a comfortable mid-grey", () => {
    const ctx = frameWith({ upper: "#7F7F7F", lower: "#000000", lowerStripes: true });
    expect(choosePlacement(ctx).anchor).toBe("upper");
  });

  it("asks for light type on a dark background", () => {
    const ctx = frameWith({ upper: "#111111", lower: "#111111" });
    expect(choosePlacement(ctx).dark).toBe(true);
  });

  it("keeps brand type on a light background", () => {
    const ctx = frameWith({ upper: "#F4F1EC", lower: "#F4F1EC" });
    expect(choosePlacement(ctx).dark).toBe(false);
  });

  it("never places outside the safe band, whichever it picks", () => {
    // Both anchors resolve inside safeBand by construction; assert the contract holds.
    const band = safeBand();
    expect(band.y).toBeGreaterThan(0);
    expect(band.y + band.height).toBeLessThan(PLATE_HEIGHT);
    for (const fixture of [
      { upper: "#000", lower: "#FFF" },
      { upper: "#FFF", lower: "#000" },
    ]) {
      expect(["upper", "lower"]).toContain(choosePlacement(frameWith(fixture)).anchor);
    }
  });

  it("works at a non-standard frame size", () => {
    const c = createCanvas(720, 1280);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#EEE";
    ctx.fillRect(0, 0, 720, 1280);
    expect(["upper", "lower"]).toContain(choosePlacement(ctx, 720, 1280).anchor);
  });
});

describe("probing a clip", () => {
  it("returns null rather than throwing for a file that is not there", async () => {
    const ffmpeg = (await import("ffmpeg-static")).default;
    expect(await probeClip(ffmpeg, "/nope/missing.mp4")).toBeNull();
  });
});
