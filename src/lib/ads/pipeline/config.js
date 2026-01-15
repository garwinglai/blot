/**
 * V4 Ad Generation Pipeline - Central Configuration
 *
 * All magic numbers and configurable values in one place.
 * This makes tuning the pipeline much easier.
 */

/**
 * Canvas format presets
 * Standard social media and ad dimensions
 */
export const CANVAS_FORMATS = {
  square: { width: 1080, height: 1080, aspect: "1:1" },
  portrait: { width: 1080, height: 1350, aspect: "4:5" },
  landscape: { width: 1200, height: 628, aspect: "1.91:1" },
  story: { width: 1080, height: 1920, aspect: "9:16" },
  wide: { width: 1920, height: 1080, aspect: "16:9" },
};

/**
 * Depth blur amounts (base values for 1080px canvas)
 * Scaled proportionally for other sizes
 */
export const DEPTH_BLUR = {
  far: 8,      // Far background elements
  mid: 4,      // Mid-distance elements
  near: 2,     // Near foreground elements
  sharp: 0,    // Product and key elements
  baseWidth: 1080, // Reference width for scaling
};

/**
 * Typography scaling factors
 * Font sizes as percentage of canvas width
 */
export const TYPOGRAPHY = {
  heroScale: 0.07,         // Hero word size
  headlineScale: 0.055,    // Standard headline size
  subheadScale: 0.025,     // Subhead size
  ctaScale: 0.02,          // CTA button text size
  minFontSize: 16,         // Never go below this
  maxFontSize: 200,        // Never go above this
  lineHeightMultiplier: 1.1, // Tight line height for ads
};

/**
 * Quality check thresholds
 */
export const QUALITY_THRESHOLDS = {
  preComposite: 70,
  postComposite: 70,
  typography: 70,
  final: 75,
  brandColorUsage: 50,
  lightingConsistency: 60,
  copyTypographyAlignment: 60,
  productContrast: 1.5,    // Minimum contrast ratio for product visibility
  textContrast: 4.5,       // WCAG AA minimum for normal text
  largeTextContrast: 3.0,  // WCAG AA minimum for large text
};

/**
 * Color matching intensity caps
 * Prevents over-processing on retries
 */
export const COLOR_MATCHING = {
  maxTempIntensity: 1.5,
  maxLuminosityIntensity: 1.5,
  maxSaturationIntensity: 1.5,
  defaultTempIntensity: 0.4,
  defaultLuminosityIntensity: 0.3,
  defaultSaturationIntensity: 0.25,
};

/**
 * API timeout and retry settings
 */
export const API_SETTINGS = {
  FAL_TIMEOUT_MS: 60000,       // 60 seconds for image generation
  CLAUDE_TIMEOUT_MS: 30000,    // 30 seconds for text generation
  FAL_MAX_RETRIES: 2,          // Default retry count
  RETRY_DELAY_MS: 1000,        // Base delay between retries
};

/**
 * Layout validation bounds
 * Ensures Claude-returned values are within valid ranges
 */
export const LAYOUT_BOUNDS = {
  position: { min: -0.2, max: 1.2 },  // Allow slight overflow for bleeds
  scale: { min: 0.05, max: 1.5 },
  rotation: { min: -180, max: 180 },
  zIndex: { min: 0, max: 20 },
  maxWidth: { min: 0.1, max: 1.0 },
  blur: { min: 0, max: 50 },
  opacity: { min: 0, max: 1 },
  validAnchors: [
    "center",
    "top-left",
    "top-right",
    "top-center",
    "bottom-left",
    "bottom-right",
    "bottom-center",
  ],
};

/**
 * Composition validation weights
 * How much each factor contributes to overall score
 */
export const COMPOSITION_WEIGHTS = {
  ruleOfThirds: 0.25,
  goldenRatio: 0.15,
  visualBalance: 0.35,
  negativeSpace: 0.25,
};

/**
 * Grain settings by brand profile
 */
export const GRAIN_SETTINGS = {
  minimal: {
    apply: false,  // No grain for minimal/clean brands
    style: "fine",
    opacity: 0,
  },
  moderate: {
    apply: true,
    style: "fine",
    opacity: 0.08,
  },
  rich: {
    apply: true,
    style: "medium",
    opacity: 0.12,
  },
};

/**
 * Shadow configuration by lighting direction
 */
export const SHADOW_CONFIGS = {
  "top-left": { offsetX: 15, offsetY: 15, angle: 135 },
  "top-right": { offsetX: -15, offsetY: 15, angle: 45 },
  "diffused": { offsetX: 0, offsetY: 10, angle: 90 },
  "dramatic-side": { offsetX: 25, offsetY: 8, angle: 160 },
};

/**
 * Copy character limits (defaults)
 */
export const COPY_LIMITS = {
  headlineMaxChars: 50,
  headlineLineChars: 25,
  subheadMaxChars: 80,
  ctaMaxChars: 15,
  minWordLength: 2,        // Words shorter than this should be combined
  maxWordLength: 20,       // Words longer than this may need hyphenation
};

/**
 * Get scaled depth blur for a given canvas width
 *
 * @param {number} canvasWidth - Canvas width in pixels
 * @returns {Object} Scaled blur amounts
 */
export function getScaledDepthBlur(canvasWidth) {
  const scale = canvasWidth / DEPTH_BLUR.baseWidth;
  return {
    far: Math.round(DEPTH_BLUR.far * scale),
    mid: Math.round(DEPTH_BLUR.mid * scale),
    near: Math.round(DEPTH_BLUR.near * scale),
    sharp: 0,
  };
}

/**
 * Get scaled font size for a given canvas and scale factor
 *
 * @param {number} canvasWidth - Canvas width in pixels
 * @param {number} scaleFactor - Scale factor (from TYPOGRAPHY)
 * @returns {number} Font size in pixels (clamped to min/max)
 */
export function getScaledFontSize(canvasWidth, scaleFactor) {
  const size = Math.round(canvasWidth * scaleFactor);
  return Math.max(
    TYPOGRAPHY.minFontSize,
    Math.min(TYPOGRAPHY.maxFontSize, size)
  );
}

/**
 * Clamp a value to valid layout bounds
 *
 * @param {number} value - Value to clamp
 * @param {string} boundType - Type of bound ('position', 'scale', etc.)
 * @returns {number} Clamped value
 */
export function clampToLayoutBounds(value, boundType) {
  const bounds = LAYOUT_BOUNDS[boundType];
  if (!bounds) return value;
  return Math.max(bounds.min, Math.min(bounds.max, value));
}

/**
 * Validate an anchor value
 *
 * @param {string} anchor - Anchor value to validate
 * @returns {string} Valid anchor (or "center" if invalid)
 */
export function validateAnchor(anchor) {
  if (LAYOUT_BOUNDS.validAnchors.includes(anchor)) {
    return anchor;
  }
  console.warn(`[Config] Invalid anchor "${anchor}", defaulting to "center"`);
  return "center";
}

/**
 * Get grain settings based on brand visual profile density
 *
 * @param {string} density - Brand density ("minimal", "moderate", "rich")
 * @returns {Object} Grain settings
 */
export function getGrainSettings(density) {
  return GRAIN_SETTINGS[density] || GRAIN_SETTINGS.moderate;
}
