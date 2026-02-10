/**
 * Logo Placement
 *
 * Resizes and positions the brand logo according to the template region.
 */

import sharp from "sharp";

/**
 * Place a logo within its template region.
 *
 * @param {Buffer} logoBuffer
 * @param {Object} region — { x, y, maxWidth, anchor }
 * @param {{ width: number, height: number }} canvas
 * @returns {Promise<{ input: Buffer, left: number, top: number }|null>}
 */
export async function placeLogo(logoBuffer, region, canvas) {
  if (!logoBuffer || !region) return null;

  try {
    const maxW = Math.round((region.maxWidth || 0.1) * canvas.width);
    // Cap height proportionally — logos tend to be wide
    const maxH = Math.round(maxW * 1.5);

    const resized = await sharp(logoBuffer)
      .resize(maxW, maxH, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();

    const meta = await sharp(resized).metadata();
    const w = meta.width;
    const h = meta.height;

    const cx = Math.round(region.x * canvas.width);
    const cy = Math.round(region.y * canvas.height);
    const anchor = region.anchor || "top-left";

    let left = cx;
    let top = cy;

    if (anchor.includes("center") && !anchor.includes("top") && !anchor.includes("bottom")) {
      top -= Math.round(h / 2);
    }
    if (anchor === "center") {
      left -= Math.round(w / 2);
      top  -= Math.round(h / 2);
    }
    if (anchor.includes("right"))  left -= w;
    if (anchor.includes("bottom")) top -= h;

    // Clamp to canvas bounds
    left = Math.max(0, Math.min(canvas.width - w, left));
    top  = Math.max(0, Math.min(canvas.height - h, top));

    return { input: resized, left, top };
  } catch (err) {
    console.warn("[Logo] Placement failed:", err.message);
    return null;
  }
}
