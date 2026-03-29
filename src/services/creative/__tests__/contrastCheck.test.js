import { describe, it, expect } from "vitest";
import { createCanvas } from "canvas";
import { checkContrast } from "../contrastCheck";

/**
 * Helper: create a solid-color PNG buffer.
 */
function makeSolidPng(color, width = 1080, height = 1080) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  return canvas.toBuffer("image/png");
}

const makeSpec = (bgColor, textColor = "#1a1a1a") => ({
  dimensions: { width: 1080, height: 1080 },
  brandColors: { primary: "#ff0000", secondary: bgColor, text: textColor },
});

describe("checkContrast", () => {
  it("returns high ratio for white text on black background", async () => {
    const buffer = makeSolidPng("#000000");
    const spec = makeSpec("#000000", "#ffffff");
    const result = await checkContrast(buffer, spec);
    // White on black should yield ratio near 21
    expect(result.ratio).toBeGreaterThanOrEqual(19);
    expect(result.pass).toBe(true);
    expect(result.correction).toBeNull();
  });

  it("returns low ratio for same-color text and background", async () => {
    const buffer = makeSolidPng("#808080");
    const spec = makeSpec("#808080", "#808080");
    const result = await checkContrast(buffer, spec);
    // Same color should yield ratio near 1
    expect(result.ratio).toBeLessThan(2);
    expect(result.pass).toBe(false);
  });

  it("suggests #ffffff correction when background is dark", async () => {
    const buffer = makeSolidPng("#000000");
    const spec = makeSpec("#000000", "#333333");
    const result = await checkContrast(buffer, spec);
    // Dark text on dark bg fails; white gives better contrast on dark
    expect(result.pass).toBe(false);
    expect(result.correction).toBe("#ffffff");
  });

  it("suggests #1a1a1a correction when background is light", async () => {
    const buffer = makeSolidPng("#ffffff");
    const spec = makeSpec("#ffffff", "#cccccc");
    const result = await checkContrast(buffer, spec);
    // Light text on light bg fails; dark gives better contrast on light
    expect(result.pass).toBe(false);
    expect(result.correction).toBe("#1a1a1a");
  });

  it("passes when contrast ratio >= 4.5", async () => {
    const buffer = makeSolidPng("#ffffff");
    const spec = makeSpec("#ffffff", "#1a1a1a");
    const result = await checkContrast(buffer, spec);
    expect(result.pass).toBe(true);
    expect(result.ratio).toBeGreaterThanOrEqual(4.5);
    expect(result.correction).toBeNull();
  });

  it("fails when contrast ratio < 4.5", async () => {
    const buffer = makeSolidPng("#888888");
    const spec = makeSpec("#888888", "#999999");
    const result = await checkContrast(buffer, spec);
    expect(result.pass).toBe(false);
    expect(result.ratio).toBeLessThan(4.5);
    expect(result.correction).toBeTruthy();
  });

  it("handles non-square dimensions", async () => {
    const buffer = makeSolidPng("#000000", 1080, 1920);
    const spec = {
      dimensions: { width: 1080, height: 1920 },
      brandColors: { text: "#ffffff" },
    };
    const result = await checkContrast(buffer, spec);
    expect(result.pass).toBe(true);
    expect(result.ratio).toBeGreaterThan(15);
  });

  it("defaults text color to #1a1a1a when brandColors.text missing", async () => {
    const buffer = makeSolidPng("#ffffff");
    const spec = {
      dimensions: { width: 1080, height: 1080 },
      brandColors: {},
    };
    const result = await checkContrast(buffer, spec);
    // #1a1a1a on white should pass easily
    expect(result.pass).toBe(true);
  });
});
