/**
 * Aspect-ratio helpers for ad creatives.
 *
 * Meta serves a handful of canonical shapes — square feed (1:1), portrait feed
 * (4:5), and full-screen vertical (9:16) are the three we generate per ad. This
 * maps raw pixel dimensions to the nearest canonical label (within a tolerance)
 * so the variant map, the asset thumbnails, and the preview chips all speak the
 * same vocabulary from one source of truth.
 *
 * Pure + dependency-free so the API routes, the UI, and tests can all share it.
 */

// The three ratios we generate for a creative, in display order. Each canonical
// entry carries its decimal ratio (width / height) for nearest-match scoring.
export const CREATIVE_ASPECTS = ["1:1", "4:5", "9:16"];

/**
 * ⚠️ The only two shapes a generated still ad is rendered in.
 *
 * 9:16 is in CREATIVE_ASPECTS for Reels clips and uploads, not feed stills. Left
 * free, the image model follows the product photo's shape, and Meta crops an odd
 * ratio on the way into the feed, cutting the composed layout.
 *
 * Portrait is the default and square the fallback. 4:5 takes the largest vertical
 * footprint Meta gives a still in the feed, and a 4:5 crops down to 1:1 far better
 * than a 1:1 stretches up.
 *
 * 9:16 stays off this list. Stories and Reels take a static 9:16, but a still
 * generally loses to video there.
 */
export const AD_IMAGE_ASPECTS = ["4:5", "1:1"];
export const DEFAULT_AD_IMAGE_ASPECT = "4:5";

/**
 * The composition the art director writes for, from the ratio the render will
 * actually produce.
 *
 * ⚠️ The ratio reaches the image model as a parameter and the art director as this
 * word, and the two must agree. Passing only the ratio gets a scene composed for the
 * wrong frame, with the subject floating in dead space.
 */
export function frameShapeFor(aspectRatio) {
  if (aspectRatio === "9:16") return "vertical";
  if (aspectRatio === "4:5") return "portrait";
  return "square";
}

// Broader catalog for labeling arbitrary uploads (not just the three we make).
const CANONICAL = [
  { label: "1:1", ratio: 1 / 1 },
  { label: "4:5", ratio: 4 / 5 },
  { label: "9:16", ratio: 9 / 16 },
  { label: "16:9", ratio: 16 / 9 },
  { label: "4:3", ratio: 4 / 3 },
  { label: "3:4", ratio: 3 / 4 },
  { label: "2:3", ratio: 2 / 3 },
  { label: "3:2", ratio: 3 / 2 },
];

// Relative tolerance for snapping to a canonical ratio. nano-banana renders at
// the requested ratio but can be a pixel or two off (e.g. 1024x1280 = exactly
// 4:5, but 1080x1349 is ~0.4% off 4:5). 4% comfortably absorbs that without
// bleeding into a neighbouring shape.
const TOLERANCE = 0.04;

/**
 * Map pixel dimensions to the nearest canonical aspect label, or "custom" when
 * nothing is close. Returns null when dimensions are missing/invalid.
 *
 * @param {number|null|undefined} width
 * @param {number|null|undefined} height
 * @returns {"1:1"|"4:5"|"9:16"|"16:9"|"4:3"|"3:4"|"2:3"|"3:2"|"custom"|null}
 */
export function aspectRatioLabel(width, height) {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  const ratio = w / h;
  let best = null;
  let bestDelta = Infinity;
  for (const c of CANONICAL) {
    // Relative difference so the tolerance behaves consistently across shapes.
    const delta = Math.abs(ratio - c.ratio) / c.ratio;
    if (delta < bestDelta) {
      bestDelta = delta;
      best = c.label;
    }
  }
  return bestDelta <= TOLERANCE ? best : "custom";
}

/**
 * CSS aspect-ratio string ("1 / 1") for a creative aspect label, for sizing
 * preview frames. Falls back to square for unknown labels.
 */
export function aspectToCss(label) {
  switch (label) {
    case "4:5":
      return "4 / 5";
    case "9:16":
      return "9 / 16";
    case "16:9":
      return "16 / 9";
    case "1:1":
    default:
      return "1 / 1";
  }
}

/**
 * The size the image model draws every ad at (owner call 2026-11-04). Unset, Nano Banana Pro drew at
 * its 1K default, 928x1152 for 4:5, under Meta's 1080x1350; on fal its 2K costs the same as 1K.
 * Sent only to the models that take a size (services/fal/models withResolution).
 */
export const AD_IMAGE_RESOLUTION = "2K";
