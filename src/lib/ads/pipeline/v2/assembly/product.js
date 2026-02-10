/**
 * Product Placement
 *
 * Resizes product image to fit its template region,
 * generates a drop shadow, and returns layer data
 * ready for Sharp compositing.
 */

import sharp from "sharp";
import { PRODUCT_SHADOW } from "../config";

/**
 * Calculate pixel-space bounding box from a normalized template region.
 *
 * @param {Object} region — { x, y, maxWidth, maxHeight, anchor }
 * @param {{ width: number, height: number }} canvas
 * @returns {{ left: number, top: number, boxW: number, boxH: number }}
 */
function regionToBox(region, canvas) {
  const boxW = Math.round((region.maxWidth || 0.5) * canvas.width);
  const boxH = Math.round((region.maxHeight || 0.5) * canvas.height);
  const cx = Math.round(region.x * canvas.width);
  const cy = Math.round(region.y * canvas.height);

  // Anchor adjustments
  const anchor = region.anchor || "center";
  let left = cx;
  let top = cy;

  if (anchor.includes("center")) {
    if (!anchor.includes("top") && !anchor.includes("bottom")) top -= Math.round(boxH / 2);
    if (!anchor.includes("left") && !anchor.includes("right")) left -= Math.round(boxW / 2);
  }
  if (anchor.includes("top"))    { /* top stays */ }
  if (anchor.includes("bottom")) top -= boxH;
  if (anchor.includes("right"))  left -= boxW;
  // "center" (no prefix) → centered both axes
  if (anchor === "center") {
    left = cx - Math.round(boxW / 2);
    top  = cy - Math.round(boxH / 2);
  }

  return { left, top, boxW, boxH };
}

/**
 * Place a product image within a template region.
 *
 * Returns an array of Sharp composite layer descriptors (shadow + product).
 *
 * @param {Buffer} productBuffer — raw product image bytes
 * @param {Object} region — template region for product
 * @param {{ width: number, height: number }} canvas
 * @returns {Promise<{ layers: Array, productBox: { left, top, width, height } }>}
 */
export async function placeProduct(productBuffer, region, canvas) {
  const { left, top, boxW, boxH } = regionToBox(region, canvas);

  // Resize product to fit within region, preserving aspect ratio
  const resized = await sharp(productBuffer)
    .resize(boxW, boxH, { fit: "inside", withoutEnlargement: false })
    .png()
    .toBuffer();

  const meta = await sharp(resized).metadata();
  const finalW = meta.width;
  const finalH = meta.height;

  // Center the resized image within the bounding box
  const offsetLeft = left + Math.round((boxW - finalW) / 2);
  const offsetTop  = top  + Math.round((boxH - finalH) / 2);

  // Clamp to canvas
  const clampedLeft = Math.max(0, Math.min(canvas.width - finalW, offsetLeft));
  const clampedTop  = Math.max(0, Math.min(canvas.height - finalH, offsetTop));

  // ── Drop shadow ────────────────────────────────────────────────
  let shadowLayer = null;
  try {
    // Extract alpha for shadow mask
    const alpha = await sharp(resized).ensureAlpha().extractChannel(3).toBuffer();

    const shadowBuf = await sharp({
      create: {
        width: finalW,
        height: finalH,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: PRODUCT_SHADOW.opacity },
      },
    })
      .composite([{ input: alpha, blend: "dest-in" }])
      .blur(PRODUCT_SHADOW.blur)
      .png()
      .toBuffer();

    shadowLayer = {
      input: shadowBuf,
      left: clampedLeft + PRODUCT_SHADOW.offsetX,
      top:  clampedTop  + PRODUCT_SHADOW.offsetY,
    };
  } catch {
    // Shadow generation is non-critical — skip silently
  }

  const layers = [];
  if (shadowLayer) layers.push(shadowLayer);
  layers.push({ input: resized, left: clampedLeft, top: clampedTop });

  return {
    layers,
    productBox: { left: clampedLeft, top: clampedTop, width: finalW, height: finalH },
  };
}
