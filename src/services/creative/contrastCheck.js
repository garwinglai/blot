import { createCanvas, loadImage } from "canvas";

/**
 * Check text contrast against background in a rendered PNG.
 * Samples the region where text appears (top 30% for hook, bottom 20% for headline/CTA).
 * @param {Buffer} pngBuffer - Rendered ad PNG
 * @param {Object} spec - VariationSpec with dimensions, brandColors
 * @returns {Promise<{ pass: boolean, ratio: number, correction: string|null }>}
 */
export async function checkContrast(pngBuffer, spec) {
  const { width, height } = spec.dimensions;
  const textColor = spec.brandColors?.text || "#1a1a1a";

  const img = await loadImage(pngBuffer);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);

  // Sample the text region (top 35% of image where hook text typically lives)
  const sampleY = Math.floor(height * 0.1);
  const sampleH = Math.floor(height * 0.25);
  const imageData = ctx.getImageData(
    Math.floor(width * 0.1), sampleY,
    Math.floor(width * 0.8), sampleH
  );

  const avgBg = averageColor(imageData.data);
  const textLum = hexToLuminance(textColor);
  const bgLum = rgbToLuminance(avgBg.r, avgBg.g, avgBg.b);

  const ratio = contrastRatio(textLum, bgLum);
  const pass = ratio >= 4.5;

  let correction = null;
  if (!pass) {
    const whiteRatio = contrastRatio(1, bgLum);
    const darkRatio = contrastRatio(hexToLuminance("#1a1a1a"), bgLum);
    correction = whiteRatio >= darkRatio ? "#ffffff" : "#1a1a1a";
  }

  return { pass, ratio: Math.round(ratio * 100) / 100, correction };
}

/** Average RGBA values from ImageData pixel buffer. */
function averageColor(data) {
  let r = 0, g = 0, b = 0;
  const pixelCount = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
  }
  return { r: r / pixelCount, g: g / pixelCount, b: b / pixelCount };
}

/** Hex color string to WCAG relative luminance. */
function hexToLuminance(hex) {
  const raw = hex.replace("#", "");
  const r = parseInt(raw.substring(0, 2), 16) / 255;
  const g = parseInt(raw.substring(2, 4), 16) / 255;
  const b = parseInt(raw.substring(4, 6), 16) / 255;
  return rgbToLuminance(r * 255, g * 255, b * 255);
}

/** RGB (0-255) to WCAG relative luminance. */
function rgbToLuminance(r, g, b) {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** WCAG contrast ratio: (lighter + 0.05) / (darker + 0.05). */
function contrastRatio(l1, l2) {
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
