// Deterministic, client-side pixel ops for the Canvas studio. No AI — just
// canvas math (crop, and later flatten/composite for text + shapes). Keeping
// these pure and separate makes them testable and keeps the stage components
// about UI, not pixels.

function loadImageEl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

/**
 * Crop an image to a region given in the image's own pixel coordinates.
 * Returns a PNG data URL of just that region. The region is clamped to the
 * image bounds so an out-of-range rect can't produce a blank/garbled result.
 *
 * @param {string} url — source image (must be CORS-fetchable, e.g. a Fal URL)
 * @param {{x:number,y:number,width:number,height:number}} region — in image px
 * @returns {Promise<string>} PNG data URL of the cropped region
 */
export async function cropImage(url, region) {
  const img = await loadImageEl(url);
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;

  const x = Math.max(0, Math.min(Math.round(region.x), iw - 1));
  const y = Math.max(0, Math.min(Math.round(region.y), ih - 1));
  const width = Math.max(1, Math.min(Math.round(region.width), iw - x));
  const height = Math.max(1, Math.min(Math.round(region.height), ih - y));

  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, x, y, width, height, 0, 0, width, height);
  return c.toDataURL("image/png");
}

// Fill color for the new margins an outpaint must paint into. A flat neutral the
// model reads as "empty canvas to extend the scene into" — tune in one place.
export const OUTPAINT_PAD = "#808080";

/**
 * Pad an image onto a larger canvas of a target aspect ratio, centered, with the
 * deficient axis extended (never crops — outpaint only ADDS space). The margins
 * are filled with a flat neutral the AI then paints over. Returns a PNG data URL
 * the edit model reshapes; the longest edge is capped so the upload stays sane.
 *
 * @param {string} url — source image (CORS-fetchable)
 * @param {number} ar — target aspect ratio (width / height)
 * @param {number} [maxSide=1536] — cap for the padded canvas's longest edge
 * @returns {Promise<string>} PNG data URL of the padded canvas
 */
export async function padToRatio(url, ar, maxSide = 1536) {
  const img = await loadImageEl(url);
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;

  // Extend the axis that's short for the target ratio; keep the other as-is.
  let cw;
  let ch;
  if (ar >= iw / ih) {
    ch = ih;
    cw = Math.round(ih * ar);
  } else {
    cw = iw;
    ch = Math.round(iw / ar);
  }

  // Scale the whole composite down if it would exceed the upload cap.
  const scale = Math.max(cw, ch) > maxSide ? maxSide / Math.max(cw, ch) : 1;
  cw = Math.round(cw * scale);
  ch = Math.round(ch * scale);
  const dw = Math.round(iw * scale);
  const dh = Math.round(ih * scale);

  const c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext("2d");
  ctx.fillStyle = OUTPAINT_PAD;
  ctx.fillRect(0, 0, cw, ch);
  ctx.drawImage(img, Math.round((cw - dw) / 2), Math.round((ch - dh) / 2), dw, dh);
  return c.toDataURL("image/png");
}
