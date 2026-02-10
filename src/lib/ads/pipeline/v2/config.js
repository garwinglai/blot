/**
 * V2 Pipeline Configuration
 *
 * All constants in one place. No magic numbers in business logic.
 */

/** Canvas format presets */
export const CANVAS_FORMATS = {
  square:    { width: 1080, height: 1080, aspect: "1:1" },
  landscape: { width: 1200, height: 628,  aspect: "1.91:1" },
  portrait:  { width: 1080, height: 1350, aspect: "4:5" },
  story:     { width: 1080, height: 1920, aspect: "9:16" },
};

/** Typography sizing (fraction of canvas width) */
export const TYPO = {
  headlineSizeRatio: 0.065,   // ~70px on a 1080 canvas
  subheadSizeRatio:  0.028,   // ~30px on a 1080 canvas
  minFontSize: 18,
  maxFontSize: 160,
  headlineWeight: 700,
  subheadWeight: 400,
  lineHeight: 1.15,
  svgDensity: 150,            // DPI for SVG → PNG rendering
};

/** Quality thresholds */
export const QUALITY = {
  minLargeTextContrast: 3.0,  // WCAG AA for large text
  minBodyTextContrast: 4.5,   // WCAG AA for normal text
  minProductAreaPct: 0.10,    // Product must cover >= 10% of canvas
  maxTextOverlapPct: 0.10,    // Text may overlap product region by at most 10%
  maxFallbackAttempts: 3,
};

/** Shadow defaults for product placement */
export const PRODUCT_SHADOW = {
  offsetX: 0,
  offsetY: 12,
  blur: 25,
  opacity: 0.25,
};

/** Generation version stored in Supabase */
export const GENERATION_VERSION = 5;
