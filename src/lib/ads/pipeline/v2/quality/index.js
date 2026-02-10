/**
 * Quality Gate — programmatic checks for generated creatives.
 *
 * Every check is deterministic. No LLM calls.
 * Returns { passed, score, failures[] }.
 */

import sharp from "sharp";
import { contrastRatio, parseColor } from "./contrast";
import { QUALITY } from "../config";

/**
 * @typedef {Object} QualityResult
 * @property {boolean} passed
 * @property {number} score — 0-100
 * @property {{ check: string, detail: string }[]} failures
 */

/**
 * Run all quality checks on a generated creative.
 *
 * @param {Buffer} imageBuffer — final composited image
 * @param {Object} spec — CreativeSpec used to build the image
 * @param {{ width: number, height: number }} canvas
 * @param {Object} [meta] — extra metadata (e.g. productBox)
 * @returns {Promise<QualityResult>}
 */
export async function checkQuality(imageBuffer, spec, canvas, meta = {}) {
  const failures = [];
  let score = 100;

  // ── 1. Text contrast ──────────────────────────────────────────
  const bgSample = await sampleRegion(imageBuffer, spec.template.regions.headline, canvas);
  if (bgSample && spec.copy?.headline?.color) {
    const cr = contrastRatio(spec.copy.headline.color, bgSample);
    if (!cr.passes_aa_large) {
      failures.push({
        check: "headline_contrast",
        detail: `Headline contrast ${cr.ratio}:1 < ${QUALITY.minLargeTextContrast}:1 (bg≈${bgSample})`,
        sampledBg: bgSample, // actual background color behind text
      });
      score -= 25;
    }
  }

  if (spec.copy?.subhead?.text) {
    const subBg = await sampleRegion(imageBuffer, spec.template.regions.subhead, canvas);
    if (subBg && spec.copy.subhead.color) {
      const cr = contrastRatio(spec.copy.subhead.color, subBg);
      if (!cr.passes_aa_large) {
        failures.push({
          check: "subhead_contrast",
          detail: `Subhead contrast ${cr.ratio}:1 < ${QUALITY.minLargeTextContrast}:1`,
          sampledBg: subBg, // actual background color behind text
        });
        score -= 15;
      }
    }
  }

  // ── 2. Product visibility ─────────────────────────────────────
  if (meta.productBox && spec.productType === "transparent") {
    const pArea = meta.productBox.width * meta.productBox.height;
    const cArea = canvas.width * canvas.height;
    const pct = pArea / cArea;
    if (pct < QUALITY.minProductAreaPct) {
      failures.push({
        check: "product_size",
        detail: `Product covers ${(pct * 100).toFixed(1)}% < ${(QUALITY.minProductAreaPct * 100)}% minimum`,
      });
      score -= 20;
    }
  }

  // ── 3. Brand color presence ───────────────────────────────────
  const brandColors = (spec.brandKit?.colors || []).map((c) => c.hex).filter(Boolean);
  if (brandColors.length > 0) {
    const hasBrandColor = checkBrandColorInSpec(spec, brandColors);
    if (!hasBrandColor) {
      failures.push({
        check: "brand_color",
        detail: "No brand color found in background or text",
      });
      score -= 10;
    }
  }

  // ── 4. Canvas bounds (text regions) ───────────────────────────
  const boundsOk = checkTextBounds(spec.template.regions, canvas);
  if (!boundsOk) {
    failures.push({
      check: "canvas_bounds",
      detail: "Text region extends outside canvas",
    });
    score -= 15;
  }

  score = Math.max(0, score);

  return {
    passed: failures.length === 0,
    score,
    failures,
  };
}

// ─── Helpers ─────────────────────────────────────────────────────────

/**
 * Sample the average color of a small region from the image buffer.
 *
 * @param {Buffer} imageBuffer
 * @param {Object} region — normalized { x, y, maxWidth }
 * @param {{ width: number, height: number }} canvas
 * @returns {Promise<string|null>} hex color or null
 */
async function sampleRegion(imageBuffer, region, canvas) {
  if (!region) return null;

  try {
    const left = Math.max(0, Math.round(region.x * canvas.width) - 50);
    const top  = Math.max(0, Math.round(region.y * canvas.height) - 10);
    const w    = Math.min(100, canvas.width - left);
    const h    = Math.min(40, canvas.height - top);

    const { data, info } = await sharp(imageBuffer)
      .extract({ left, top, width: w, height: h })
      .raw()
      .toBuffer({ resolveWithObject: true });

    // Average color
    let rSum = 0, gSum = 0, bSum = 0;
    const pixels = data.length / info.channels;
    for (let i = 0; i < data.length; i += info.channels) {
      rSum += data[i];
      gSum += data[i + 1];
      bSum += data[i + 2];
    }

    const r = Math.round(rSum / pixels);
    const g = Math.round(gSum / pixels);
    const b = Math.round(bSum / pixels);

    return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
  } catch {
    return null;
  }
}

/**
 * Check whether any brand color is used in the spec (bg or text).
 */
function checkBrandColorInSpec(spec, brandColors) {
  const normalize = (hex) => (hex || "").replace("#", "").toLowerCase();
  const brandSet = new Set(brandColors.map(normalize));

  // Check background config
  const bgColors = [spec.bgConfig?.color, spec.bgConfig?.color1, spec.bgConfig?.color2].filter(Boolean);
  for (const c of bgColors) {
    if (brandSet.has(normalize(c))) return true;
  }

  // Check text colors
  const textColors = [
    spec.copy?.headline?.color,
    spec.copy?.headline?.emphasisColor,
    spec.copy?.subhead?.color,
  ].filter(Boolean);
  for (const c of textColors) {
    if (brandSet.has(normalize(c))) return true;
  }

  return false;
}

/**
 * Verify that text regions fall within the canvas.
 */
function checkTextBounds(regions, canvas) {
  for (const key of ["headline", "subhead"]) {
    const r = regions[key];
    if (!r) continue;
    const x = r.x * canvas.width;
    const y = r.y * canvas.height;
    if (x < 0 || y < 0 || x > canvas.width || y > canvas.height) return false;
  }
  return true;
}
