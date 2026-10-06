/**
 * Brush math, kept out of the stage so it can be tested. All coordinates are the
 * active image's native pixels; `view` is the visible area (the applied crop, or
 * the whole image), which is also what the model is sent.
 */

/** Brush diameter: a fixed share of the picture, so it feels the same on any size. */
export function brushSize(view) {
  return Math.max(8, Math.round(Math.min(view.width, view.height) * 0.06));
}

/**
 * The mark's bounding box as fractions (0..1) of the visible area, padded by the
 * brush radius since a stroke's points are its centre line. Null with no strokes.
 */
export function markBox(strokes, view, size) {
  const xs = [];
  const ys = [];
  for (const s of strokes || []) {
    for (let i = 0; i + 1 < s.points.length; i += 2) {
      xs.push(s.points[i]);
      ys.push(s.points[i + 1]);
    }
  }
  if (!xs.length || !view?.width || !view?.height) return null;
  const r = size / 2;
  const fx = (x) => Math.min(1, Math.max(0, (x - view.x) / view.width));
  const fy = (y) => Math.min(1, Math.max(0, (y - view.y) / view.height));
  const round = (n) => Math.round(n * 1000) / 1000;
  return {
    x0: round(fx(Math.min(...xs) - r)), y0: round(fy(Math.min(...ys) - r)),
    x1: round(fx(Math.max(...xs) + r)), y1: round(fy(Math.max(...ys) + r)),
  };
}
