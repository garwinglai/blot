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

// NOTE: there used to be a padToRatio() here that stretched an image onto a
// gray canvas of the target shape for the reshape tool to paint into. The model
// renders the target ratio natively, so the padding was never doing the job it
// looked like it was doing — it was handing the model a rectangle of real pixels
// it then refused to touch, which is where the seam came from.
