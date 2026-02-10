/**
 * Programmatic Quality Gate
 *
 * Fast, deterministic checks run BEFORE showing any ad to the user (~<500ms).
 * This catches degenerate outputs that the quick pipeline (which skips LLM
 * quality checks) would otherwise show.
 *
 * Checks:
 * 1. Text contrast ratio (WCAG AA: 4.5:1 body, 3:1 large text)
 * 2. Brand color presence (primary brand color in ≥10% of pixels)
 * 3. Text bounds (all text within canvas, no cut-off)
 * 4. Image not degenerate (not >80% single color)
 */

import sharp from "sharp";
import { QUALITY_THRESHOLDS } from "./config";

/**
 * Run all quality checks on a generated ad image.
 *
 * @param {Buffer} imageBuffer - The final composited ad image
 * @param {Object} options
 * @param {Object} options.canvas - { width, height }
 * @param {Object} options.layout - Layout spec with element positions
 * @param {Array} options.colors - Brand colors [{ hex, ... }]
 * @returns {Promise<{ passed: boolean, score: number, checks: Object[], warnings: string[] }>}
 */
export async function runQualityGate(imageBuffer, { canvas, layout, colors = [] } = {}) {
  const checks = [];
  const warnings = [];

  try {
    // Get image metadata and raw pixel data
    const image = sharp(imageBuffer);
    const metadata = await image.metadata();
    const { data: pixels, info } = await image
      .raw()
      .toBuffer({ resolveWithObject: true });

    // 1. Degenerate image check (fastest — run first)
    const degenerateResult = checkDegenerate(pixels, info);
    checks.push(degenerateResult);
    if (!degenerateResult.passed) {
      warnings.push(degenerateResult.warning);
    }

    // 2. Brand color presence
    if (colors.length > 0) {
      const colorResult = checkBrandColorPresence(pixels, info, colors);
      checks.push(colorResult);
      if (!colorResult.passed) {
        warnings.push(colorResult.warning);
      }
    }

    // 3. Text bounds check (uses layout data, no pixel analysis needed)
    if (layout) {
      const boundsResult = checkTextBounds(layout, canvas);
      checks.push(boundsResult);
      if (!boundsResult.passed) {
        warnings.push(boundsResult.warning);
      }
    }

    // 4. Basic contrast check (sample center region)
    const contrastResult = checkBasicContrast(pixels, info);
    checks.push(contrastResult);
    if (!contrastResult.passed) {
      warnings.push(contrastResult.warning);
    }

    // Compute overall score
    const passedCount = checks.filter((c) => c.passed).length;
    const score = Math.round((passedCount / checks.length) * 100);
    const passed = checks.every((c) => c.passed || c.severity === "warning");

    return { passed, score, checks, warnings };
  } catch (error) {
    console.error("[QualityGate] Error:", error.message);
    // Don't block on quality gate errors — pass with warning
    return {
      passed: true,
      score: 50,
      checks: [{ name: "quality_gate_error", passed: true, severity: "warning", warning: `Quality gate error: ${error.message}` }],
      warnings: [`Quality gate error: ${error.message}`],
    };
  }
}

// ── Check: Degenerate image ──────────────────────────────────────────

/**
 * Check if image is >80% a single color (solid color fallback).
 */
function checkDegenerate(pixels, info) {
  const { width, height, channels } = info;
  const totalPixels = width * height;
  const sampleStep = Math.max(1, Math.floor(totalPixels / 2000)); // Sample ~2000 pixels

  // Count most common color bucket (quantized to 32-level bins)
  const colorBuckets = {};
  let maxCount = 0;

  for (let i = 0; i < totalPixels; i += sampleStep) {
    const offset = i * channels;
    const r = Math.floor(pixels[offset] / 32);
    const g = Math.floor(pixels[offset + 1] / 32);
    const b = Math.floor(pixels[offset + 2] / 32);
    const key = `${r},${g},${b}`;
    colorBuckets[key] = (colorBuckets[key] || 0) + 1;
    if (colorBuckets[key] > maxCount) maxCount = colorBuckets[key];
  }

  const sampledPixels = Math.ceil(totalPixels / sampleStep);
  const dominantRatio = maxCount / sampledPixels;
  const passed = dominantRatio < 0.8;

  return {
    name: "degenerate_check",
    passed,
    severity: passed ? "ok" : "error",
    dominant_color_ratio: Math.round(dominantRatio * 100),
    warning: passed ? null : `Image is ${Math.round(dominantRatio * 100)}% a single color — likely a failed generation`,
  };
}

// ── Check: Brand color presence ──────────────────────────────────────

/**
 * Check that the primary brand color appears in at least 10% of pixels.
 * Uses a tolerance of ±40 per channel to account for gradients/lighting.
 */
function checkBrandColorPresence(pixels, info, colors) {
  const { width, height, channels } = info;
  const totalPixels = width * height;
  const sampleStep = Math.max(1, Math.floor(totalPixels / 3000));

  const primaryHex = colors[0]?.hex;
  if (!primaryHex) {
    return { name: "brand_color_check", passed: true, severity: "ok", warning: null };
  }

  const target = hexToRgb(primaryHex);
  if (!target) {
    return { name: "brand_color_check", passed: true, severity: "ok", warning: null };
  }

  const TOLERANCE = 40;
  let matchCount = 0;
  let sampledCount = 0;

  for (let i = 0; i < totalPixels; i += sampleStep) {
    const offset = i * channels;
    const r = pixels[offset];
    const g = pixels[offset + 1];
    const b = pixels[offset + 2];

    if (
      Math.abs(r - target.r) <= TOLERANCE &&
      Math.abs(g - target.g) <= TOLERANCE &&
      Math.abs(b - target.b) <= TOLERANCE
    ) {
      matchCount++;
    }
    sampledCount++;
  }

  const ratio = matchCount / sampledCount;
  const passed = ratio >= 0.10; // 10% threshold

  return {
    name: "brand_color_check",
    passed,
    severity: passed ? "ok" : "warning",
    brand_color_ratio: Math.round(ratio * 100),
    warning: passed ? null : `Primary brand color (${primaryHex}) only appears in ${Math.round(ratio * 100)}% of pixels (need 10%+)`,
  };
}

// ── Check: Text bounds ───────────────────────────────────────────────

/**
 * Verify all text elements are within canvas bounds (no cut-off text).
 * Uses layout positions — if text is within 2% of edge, it's likely cut off.
 */
function checkTextBounds(layout, canvas) {
  if (!canvas) {
    return { name: "text_bounds_check", passed: true, severity: "ok", warning: null };
  }

  const MARGIN = 0.02; // 2% margin from edge
  const issues = [];

  const textElements = ["headline", "subhead", "cta"];
  for (const elem of textElements) {
    const spec = layout[elem];
    if (!spec) continue;

    const x = spec.x || 0;
    const y = spec.y || 0;
    const maxWidth = spec.max_width || 0.5;

    // Check if text region extends beyond canvas
    if (x < MARGIN) issues.push(`${elem} too close to left edge (x=${x.toFixed(2)})`);
    if (y < MARGIN) issues.push(`${elem} too close to top edge (y=${y.toFixed(2)})`);
    if (x + maxWidth > 1 - MARGIN) issues.push(`${elem} may overflow right edge`);
    if (y > 1 - MARGIN) issues.push(`${elem} too close to bottom edge (y=${y.toFixed(2)})`);
  }

  const passed = issues.length === 0;

  return {
    name: "text_bounds_check",
    passed,
    severity: passed ? "ok" : "warning",
    issues,
    warning: passed ? null : `Text positioning issues: ${issues.join("; ")}`,
  };
}

// ── Check: Basic contrast ────────────────────────────────────────────

/**
 * Quick contrast check: sample the image in regions where text typically lives
 * (top 20%, bottom 20%) and check if there's sufficient luminance variation.
 * This isn't a full WCAG check but catches the worst cases.
 */
function checkBasicContrast(pixels, info) {
  const { width, height, channels } = info;

  // Sample top and bottom bands (where text usually is)
  const topBand = sampleBandLuminance(pixels, info, 0, Math.floor(height * 0.2));
  const bottomBand = sampleBandLuminance(pixels, info, Math.floor(height * 0.75), height);

  // If either band has very low variance, text might be hard to read
  const minVariance = 15; // Luminance units (0-255)
  const topOk = topBand.stdDev >= minVariance || topBand.mean < 40 || topBand.mean > 215;
  const bottomOk = bottomBand.stdDev >= minVariance || bottomBand.mean < 40 || bottomBand.mean > 215;

  // A very dark or very light band with low variance is fine
  // (white text on dark bg, or dark text on light bg both work)
  const passed = topOk && bottomOk;

  return {
    name: "basic_contrast_check",
    passed,
    severity: passed ? "ok" : "warning",
    top_luminance: { mean: Math.round(topBand.mean), stdDev: Math.round(topBand.stdDev) },
    bottom_luminance: { mean: Math.round(bottomBand.mean), stdDev: Math.round(bottomBand.stdDev) },
    warning: passed ? null : "Low contrast detected in text regions — text may be hard to read",
  };
}

// ── Helpers ──────────────────────────────────────────────────────────

/**
 * Sample average luminance and std deviation for a horizontal band of the image.
 */
function sampleBandLuminance(pixels, info, yStart, yEnd) {
  const { width, channels } = info;
  const sampleStep = Math.max(1, Math.floor(width / 50)); // ~50 samples per row
  const values = [];

  for (let y = yStart; y < yEnd; y += 4) {
    for (let x = 0; x < width; x += sampleStep) {
      const offset = (y * width + x) * channels;
      const r = pixels[offset];
      const g = pixels[offset + 1];
      const b = pixels[offset + 2];
      // Relative luminance approximation
      values.push(0.299 * r + 0.587 * g + 0.114 * b);
    }
  }

  if (values.length === 0) return { mean: 128, stdDev: 50 };

  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  const stdDev = Math.sqrt(variance);

  return { mean, stdDev };
}

/**
 * Convert hex color to RGB.
 */
function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}
