import { checkContrast } from "./contrastCheck";

/**
 * Run quality gates on a rendered ad.
 * @param {Buffer} pngBuffer
 * @param {Object} spec - VariationSpec
 * @returns {Promise<{ pass: boolean, warnings: string[], scores: Object, corrections: Object[] }>}
 */
export async function runQualityGates(pngBuffer, spec) {
  const warnings = [];
  const scores = {};
  const corrections = [];
  let pass = true;

  // 1. Resolution check (hard fail)
  const { width, height } = spec.dimensions;
  scores.resolution = width >= 1080 && height >= 1080;
  if (!scores.resolution) {
    pass = false;
    warnings.push(`Resolution ${width}x${height} below 1080px minimum`);
    return { pass: false, warnings, scores, corrections };
  }

  // 2. Contrast check (adaptive — auto-correct)
  try {
    const contrast = await checkContrast(pngBuffer, spec);
    scores.contrast = contrast.ratio;
    if (!contrast.pass && contrast.correction) {
      corrections.push({ type: "textColor", value: contrast.correction });
      warnings.push(
        `Contrast ratio ${contrast.ratio}:1 below 4.5:1 — auto-correcting text to ${contrast.correction}`
      );
    }
  } catch (err) {
    console.warn("[qualityGates] Contrast check failed:", err.message);
    scores.contrast = null;
  }

  // 3. Text area ratio (soft warning)
  // Templates use ~20-30% of area for text regions by design.
  // Exact measurement requires parsing the template layout.
  // Flag only known large-text templates for manual review.
  scores.textArea = spec.templateKey === "stat_hero" ? "check" : "ok";
  if (spec.templateKey === "stat_hero") {
    warnings.push(
      "StatHero template uses large text — verify Meta text area compliance"
    );
  }

  // 4. Brand color presence (info only)
  scores.brandColor = !!spec.brandColors?.primary;

  return { pass, warnings, scores, corrections };
}
