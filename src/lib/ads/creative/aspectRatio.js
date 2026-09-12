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
 * ⚠️ THE ONLY TWO SHAPES A GENERATED STILL AD COMES BACK IN.
 *
 * 9:16 is on the list above because a REELS clip is that shape and because an
 * upload can be, not because a feed still should be. Left free, the image model
 * follows whatever the product photo happened to be — and a chat ad shipped at
 * 1104x960 or 3:2 gets cropped by Meta on the way into the feed, which eats the
 * layout the art director just composed. Square and portrait are the two Meta
 * serves a still at, so those are the two we render.
 *
 * ⚠️ PORTRAIT IS THE DEFAULT NOW, AND SQUARE IS THE FALLBACK.
 *
 * It was the other way round on the reasoning that square is the "safe universal".
 * Safe is not the same as good: 4:5 occupies the largest vertical footprint Meta
 * gives a still in the feed, which is where conversion campaigns actually deliver,
 * and a 4:5 crops down to 1:1 far better than a 1:1 stretches up.
 *
 * The cost of the old default was concrete. Every campaign ad shipped 1:1 and
 * nothing generated the other crops — the reframe is an on-demand route no build
 * path calls — so a square went into every placement, including the ones that
 * wanted portrait, and Meta cropped or padded it.
 *
 * 9:16 stays off this list. Stories and Reels take a static 9:16, but a still
 * generally loses to video there, and we are not chasing those placements yet.
 */
export const AD_IMAGE_ASPECTS = ["4:5", "1:1"];
export const DEFAULT_AD_IMAGE_ASPECT = "4:5";

/**
 * The composition the art director writes for, from the ratio the render will
 * actually produce.
 *
 * ⚠️ THESE TWO HAVE TO AGREE. The ratio reaches the image model as a parameter and
 * reaches the art director as this word, and passing only the first is how a video
 * seed once got a scene written for "the square frame" and came back 716x1284 with
 * the subject floating between dead space. See buildArtDirectorPrompt's frameShape
 * note for the full story.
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
