/**
 * Overlay Composite
 *
 * For product images that are full-scene / lifestyle photos (not transparent).
 * Instead of generating an AI background and pasting the product on top,
 * this uses the product photo AS the ad canvas and adds text + logo on top.
 *
 * This is how 90% of professional product ads are made:
 *   1. Great product photo fills the canvas
 *   2. Subtle gradient overlay for text readability
 *   3. Text + CTA + logo on top
 *
 * Much faster than the full composite pipeline (skips background + element generation).
 */

import sharp from "sharp";
import { fetchImageBuffer } from "./composite.js";

/**
 * Create an overlay-mode ad composite.
 *
 * Takes the product image, resizes it to fill the canvas, adds gradient
 * overlays for text readability, and adds the logo. Typography is handled
 * separately by the existing typography steps.
 *
 * @param {Object} context - Pipeline context (needs canvas, hero, brandKit, layout)
 * @returns {Promise<Object>} { composite: { buffer } } — same shape as compositeAdWithTextBehind
 */
export async function compositeOverlayAd(context) {
  const { canvas, hero, brandKit, layout } = context;
  const { width, height } = canvas;

  console.log("[OverlayComposite] Starting overlay mode — product as background");

  // 1. Fetch the product image
  const heroBuffer = context._heroBuffer || await fetchImageBuffer(hero.image_url);
  if (!heroBuffer) {
    throw new Error("Failed to fetch product image for overlay composite");
  }

  // 2. Resize product image to fill the canvas (cover mode — fills, crops excess)
  const resizedProduct = await sharp(heroBuffer)
    .resize(width, height, { fit: "cover", position: "attention" })
    .toBuffer();

  console.log("[OverlayComposite] Product resized to fill canvas");

  // 3. Create gradient overlays for text readability
  // Top gradient: for headline / brand text area
  const topGradientHeight = Math.round(height * 0.30);
  const topGradient = await createGradient(width, topGradientHeight, "top");

  // Bottom gradient: for CTA / subhead area
  const bottomGradientHeight = Math.round(height * 0.25);
  const bottomGradient = await createGradient(width, bottomGradientHeight, "bottom");

  // 4. Composite: product + gradients + logo
  const layers = [
    // Top gradient overlay
    { input: topGradient, top: 0, left: 0 },
    // Bottom gradient overlay
    { input: bottomGradient, top: height - bottomGradientHeight, left: 0 },
  ];

  // 5. Add logo
  if (brandKit?.logo_url) {
    const logoBuffer = await fetchImageBuffer(brandKit.logo_url);
    if (logoBuffer) {
      const logoSpec = layout?.logo || { x: 0.92, y: 0.08, scale: 0.1, anchor: "top-right" };
      const logoPositioned = await positionLogo(logoBuffer, logoSpec, width, height);
      if (logoPositioned) {
        layers.push({
          input: logoPositioned.buffer,
          top: Math.round(logoPositioned.top),
          left: Math.round(logoPositioned.left),
        });
        console.log("[OverlayComposite] Added logo");
      }
    }
  }

  // 6. Build final composite
  const finalBuffer = await sharp(resizedProduct)
    .composite(layers)
    .png()
    .toBuffer();

  console.log("[OverlayComposite] Complete — product + gradients + logo");

  return {
    composite: { buffer: finalBuffer },
    // Set background info so downstream steps know the context
    background: { url: hero.image_url, overlay_mode: true },
    // Clear elements since we don't use them
    elements: [],
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────

/**
 * Create a gradient overlay buffer for text readability.
 * Produces a semi-transparent black gradient that fades from opaque to transparent.
 *
 * @param {number} width - Canvas width
 * @param {number} height - Gradient height
 * @param {"top" | "bottom"} direction - Gradient direction
 * @returns {Promise<Buffer>} PNG buffer with gradient
 */
async function createGradient(width, height, direction) {
  // Create gradient using SVG — reliable cross-platform method
  const gradientSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <linearGradient id="grad" x1="0%" y1="${direction === "top" ? "0%" : "100%"}" x2="0%" y2="${direction === "top" ? "100%" : "0%"}">
        <stop offset="0%" stop-color="black" stop-opacity="0.45"/>
        <stop offset="60%" stop-color="black" stop-opacity="0.15"/>
        <stop offset="100%" stop-color="black" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#grad)"/>
  </svg>`;

  return sharp(Buffer.from(gradientSvg))
    .png()
    .toBuffer();
}

/**
 * Position and resize logo for overlay.
 * Simplified version of composite.js positionElement, just for the logo.
 *
 * @param {Buffer} logoBuffer - Logo image buffer
 * @param {Object} spec - { x, y, scale, anchor }
 * @param {number} canvasWidth
 * @param {number} canvasHeight
 * @returns {Promise<Object|null>} { buffer, top, left }
 */
async function positionLogo(logoBuffer, spec, canvasWidth, canvasHeight) {
  try {
    const metadata = await sharp(logoBuffer).metadata();
    const scale = spec.scale || 0.1;
    const targetWidth = Math.round(canvasWidth * scale);
    const targetHeight = Math.round((metadata.height / metadata.width) * targetWidth);

    const resized = await sharp(logoBuffer)
      .resize(targetWidth, targetHeight, {
        fit: "contain",
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .toBuffer();

    const anchor = spec.anchor || "top-right";
    let left = Math.round(spec.x * canvasWidth);
    let top = Math.round(spec.y * canvasHeight);

    switch (anchor) {
      case "center":
        left -= Math.round(targetWidth / 2);
        top -= Math.round(targetHeight / 2);
        break;
      case "top-right":
        left -= targetWidth;
        break;
      case "top-left":
        break;
      case "bottom-right":
        left -= targetWidth;
        top -= targetHeight;
        break;
      case "bottom-left":
        top -= targetHeight;
        break;
    }

    return { buffer: resized, top, left };
  } catch (error) {
    console.warn("[OverlayComposite] Logo positioning failed:", error.message);
    return null;
  }
}
