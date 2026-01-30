/**
 * Mask Generator for ControlNet
 * Creates grayscale depth masks for layout control
 *
 * Black (0) = flat/simple areas (for text)
 * White (255) = detailed/complex areas (hero visuals)
 * Gray = moderate detail
 *
 * UPDATED: Uses soft gradient transitions instead of hard edges
 * for more natural-looking AI generation
 */

import { createCanvas } from "canvas";
import { getTemplate, getFormatDimensions } from "./templates.js";

/**
 * Blend two colors by a ratio (0 = color1, 1 = color2)
 */
function blendColors(color1, color2, ratio) {
  // Parse hex colors
  const c1 = color1.startsWith("#") ? parseInt(color1.slice(1), 16) : 0;
  const c2 = color2.startsWith("#") ? parseInt(color2.slice(1), 16) : 0xffffff;

  const r1 = (c1 >> 16) & 255;
  const g1 = (c1 >> 8) & 255;
  const b1 = c1 & 255;

  const r2 = (c2 >> 16) & 255;
  const g2 = (c2 >> 8) & 255;
  const b2 = c2 & 255;

  const r = Math.round(r1 + (r2 - r1) * ratio);
  const g = Math.round(g1 + (g2 - g1) * ratio);
  const b = Math.round(b1 + (b2 - b1) * ratio);

  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Paint a TRULY soft gradient zone (smooth S-curve transition)
 * Creates gradual blend without harsh boundaries
 */
function paintSoftGradient(ctx, x, y, w, h, startColor, endColor, direction = "vertical") {
  let gradient;

  if (direction === "vertical") {
    gradient = ctx.createLinearGradient(x, y, x, y + h);
  } else {
    gradient = ctx.createLinearGradient(x, y, x + w, y);
  }

  // TRUE soft gradient: smooth S-curve transition across full range
  // This prevents harsh color bands in generated backgrounds
  gradient.addColorStop(0, startColor);
  gradient.addColorStop(0.15, startColor);                              // Brief hold for text readability
  gradient.addColorStop(0.30, blendColors(startColor, endColor, 0.2));  // 20% blend
  gradient.addColorStop(0.45, blendColors(startColor, endColor, 0.45)); // 45% blend
  gradient.addColorStop(0.55, blendColors(startColor, endColor, 0.55)); // 55% blend
  gradient.addColorStop(0.70, blendColors(startColor, endColor, 0.8));  // 80% blend
  gradient.addColorStop(0.85, endColor);                                // Brief hold for hero area
  gradient.addColorStop(1, endColor);

  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, w, h);
}

/**
 * Generate a grayscale control mask for a layout template
 * @param {string} templateKey - Layout template key
 * @param {string} format - Ad format (square, portrait, wide)
 * @returns {Buffer} PNG image buffer
 */
export function generateMask(templateKey, format) {
  const template = getTemplate(templateKey);
  const { width, height } = getFormatDimensions(format);

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const { mask } = template;

  // Handle full canvas fills (centered-minimal, full-bleed)
  if (mask.fullCanvas) {
    const grayValue = mask.fullCanvas.color;
    ctx.fillStyle = `rgb(${grayValue}, ${grayValue}, ${grayValue})`;
    ctx.fillRect(0, 0, width, height);

    // Add vignette if specified
    if (mask.vignette) {
      addVignette(ctx, width, height);
    }

    return canvas.toBuffer("image/png");
  }

  // For text-top-hero-bottom: soft gradient from black (top) to white (bottom)
  if (mask.textZone?.y === 0 && mask.heroZone?.y !== undefined) {
    paintSoftGradient(ctx, 0, 0, width, height, "#000000", "#ffffff", "vertical");
    return canvas.toBuffer("image/png");
  }

  // For text-bottom-hero-top: soft gradient from white (top) to black (bottom)
  if (mask.heroZone?.y === 0 && mask.textZone?.y !== undefined) {
    paintSoftGradient(ctx, 0, 0, width, height, "#ffffff", "#000000", "vertical");
    return canvas.toBuffer("image/png");
  }

  // For text-left-hero-right: soft horizontal gradient
  if (mask.textZone?.x === 0 && mask.heroZone?.x !== undefined) {
    paintSoftGradient(ctx, 0, 0, width, height, "#000000", "#ffffff", "horizontal");
    return canvas.toBuffer("image/png");
  }

  // Bold-overlay: needs special handling (sandwich layout)
  if (mask.topHero && mask.textBand && mask.bottomHero) {
    // Create a soft sandwich effect
    const topEnd = Math.round((mask.topHero.y + mask.topHero.height) * height);
    const textStart = Math.round(mask.textBand.y * height);
    const textEnd = Math.round((mask.textBand.y + mask.textBand.height) * height);
    const bottomStart = Math.round(mask.bottomHero.y * height);

    // Top gradient: white to black
    paintSoftGradient(ctx, 0, 0, width, textEnd, "#ffffff", "#000000", "vertical");
    // Bottom gradient: black to white
    paintSoftGradient(ctx, 0, textStart, width, height - textStart, "#000000", "#ffffff", "vertical");

    return canvas.toBuffer("image/png");
  }

  // Fallback: original hard-edge behavior for any unhandled cases
  // Start with black (flat/simple)
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, width, height);

  // Draw white (detailed) zones
  ctx.fillStyle = "#ffffff";

  // Horizontal zones (y-based)
  if (mask.heroZone?.y !== undefined) {
    const y = Math.round(mask.heroZone.y * height);
    const h = Math.round(mask.heroZone.height * height);
    ctx.fillRect(0, y, width, h);
  }

  if (mask.topHero) {
    const y = Math.round(mask.topHero.y * height);
    const h = Math.round(mask.topHero.height * height);
    ctx.fillRect(0, y, width, h);
  }

  if (mask.bottomHero) {
    const y = Math.round(mask.bottomHero.y * height);
    const h = Math.round(mask.bottomHero.height * height);
    ctx.fillRect(0, y, width, h);
  }

  // Vertical zones (x-based) - for split layouts
  if (mask.heroZone?.x !== undefined) {
    const x = Math.round(mask.heroZone.x * width);
    const w = Math.round(mask.heroZone.width * width);
    ctx.fillRect(x, 0, w, height);
  }

  // Text band (black over white areas)
  if (mask.textBand) {
    ctx.fillStyle = "#000000";
    const y = Math.round(mask.textBand.y * height);
    const h = Math.round(mask.textBand.height * height);
    ctx.fillRect(0, y, width, h);
  }

  // Text zone (explicit black area)
  if (mask.textZone?.y !== undefined) {
    ctx.fillStyle = "#000000";
    const y = Math.round(mask.textZone.y * height);
    const h = Math.round(mask.textZone.height * height);
    ctx.fillRect(0, y, width, h);
  }

  if (mask.textZone?.x !== undefined) {
    ctx.fillStyle = "#000000";
    const x = Math.round(mask.textZone.x * width);
    const w = Math.round(mask.textZone.width * width);
    ctx.fillRect(x, 0, w, height);
  }

  return canvas.toBuffer("image/png");
}

/**
 * Add a radial vignette effect (darker at edges)
 */
function addVignette(ctx, width, height) {
  const centerX = width / 2;
  const centerY = height / 2;
  const radius = Math.max(width, height) * 0.7;

  const gradient = ctx.createRadialGradient(
    centerX,
    centerY,
    0,
    centerX,
    centerY,
    radius
  );

  gradient.addColorStop(0, "rgba(0, 0, 0, 0)"); // Transparent center
  gradient.addColorStop(0.7, "rgba(0, 0, 0, 0)");
  gradient.addColorStop(1, "rgba(0, 0, 0, 0.4)"); // Darker edges

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Generate mask and return as base64 data URL
 * Useful for previewing or sending to APIs that accept data URLs
 */
export function generateMaskDataUrl(templateKey, format) {
  const buffer = generateMask(templateKey, format);
  return `data:image/png;base64,${buffer.toString("base64")}`;
}

/**
 * Get a simple fallback mask (solid gray)
 * Used when mask generation fails
 */
export function getFallbackMask(format) {
  const { width, height } = getFormatDimensions(format);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  // Medium gray - moderate detail everywhere
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, width, height);

  return canvas.toBuffer("image/png");
}
