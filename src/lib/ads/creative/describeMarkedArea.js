/**
 * Where the user's brush mark sits, in words. Deterministic on purpose: the
 * image model sees the pink mark on the marked copy, but a sentence that says
 * "the upper left" gives the art director and the model a second anchor that
 * can't be misread.
 *
 * `box` is the mark's bounding box as fractions of the picture (0..1).
 * Returns null for anything that isn't a usable box.
 */

const pct = (n) => `${Math.round(n * 100)}%`;
const clamp01 = (n) => Math.min(1, Math.max(0, n));

function third(center, [low, mid, high]) {
  if (center < 1 / 3) return low;
  if (center > 2 / 3) return high;
  return mid;
}

export function normalizeMarkBox(box) {
  if (!box || typeof box !== "object") return null;
  const vals = [box.x0, box.y0, box.x1, box.y1].map(Number);
  if (vals.some((v) => !Number.isFinite(v))) return null;
  const [x0, y0, x1, y1] = vals.map(clamp01);
  const out = { x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) };
  if (out.x1 - out.x0 <= 0 || out.y1 - out.y0 <= 0) return null;
  return out;
}

export function describeMarkedArea(box) {
  const b = normalizeMarkBox(box);
  if (!b) return null;
  const v = third((b.y0 + b.y1) / 2, ["upper", "middle", "lower"]);
  const h = third((b.x0 + b.x1) / 2, ["left", "center", "right"]);
  const where = v === "middle" && h === "center" ? "center" : v === "middle" ? `middle ${h}` : h === "center" ? `${v} middle` : `${v} ${h}`;
  return `the ${where} of the picture (from ${pct(b.x0)} to ${pct(b.x1)} across and ${pct(b.y0)} to ${pct(b.y1)} down)`;
}
