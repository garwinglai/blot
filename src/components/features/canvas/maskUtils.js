// Shared client-side mask helpers for the Canvas studio.
// "Light transparent apricot" = the selection paint color (Brush strokes and the
// Smart Select overlay both use it so the two tools read as one selection layer).
export const APRICOT_RGB = "244, 167, 152"; // brand --color-apricot (#F4A798)
export const APRICOT_FILL = `rgba(${APRICOT_RGB}, 0.7)`;

/**
 * Rasterize Brush strokes into a binary inpaint mask (white = edit, black = keep)
 * at the image's native resolution. Points are stored in image coordinates.
 */
export function buildBrushMaskDataUrl(lines, width, height) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#fff";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const line of lines) {
    const p = line.points;
    if (p.length < 2) continue;
    ctx.lineWidth = line.brushSize;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.stroke();
  }
  return c.toDataURL("image/png");
}

function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
}

/**
 * Recolor a white-on-black SAM mask into a transparent apricot overlay so the
 * Smart Select highlight follows the object's exact shape. Falls back to the raw
 * mask URL (shown faintly) if the pixels can't be read (cross-origin block).
 * @returns {Promise<string>} a data/URL usable as an image overlay source
 */
export async function maskToApricotOverlay(maskUrl) {
  try {
    const img = await loadImage(maskUrl);
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, c.width, c.height);
    const d = imageData.data;
    const [r, g, b] = APRICOT_RGB.split(",").map(Number);
    for (let i = 0; i < d.length; i += 4) {
      const lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
      if (lum > 127) {
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
        d[i + 3] = 180;
      } else {
        d[i + 3] = 0;
      }
    }
    ctx.putImageData(imageData, 0, 0);
    return c.toDataURL("image/png");
  } catch {
    return maskUrl;
  }
}
