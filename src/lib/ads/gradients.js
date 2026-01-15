/**
 * Programmatic Gradient System for Ad Generation V3
 * No AI generation - pure CSS-like gradients using brand colors
 */

// =============================================================================
// COLOR UTILITIES
// =============================================================================

/**
 * Parse hex color to RGB
 * @param {string} hex - Hex color string
 * @returns {{ r: number, g: number, b: number }}
 */
function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16),
      }
    : { r: 0, g: 0, b: 0 };
}

/**
 * Convert RGB to hex
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @returns {string}
 */
function rgbToHex(r, g, b) {
  return `#${[r, g, b].map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Calculate luminance of a color
 * @param {string} hex - Hex color
 * @returns {number} 0-1 luminance value
 */
export function getLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const [rs, gs, bs] = [r, g, b].map((c) => {
    c = c / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/**
 * Darken a color by a percentage
 * @param {string} hex - Hex color
 * @param {number} percent - Percentage to darken (0-100)
 * @returns {string} Darkened hex color
 */
export function darken(hex, percent) {
  const { r, g, b } = hexToRgb(hex);
  const factor = 1 - percent / 100;
  return rgbToHex(r * factor, g * factor, b * factor);
}

/**
 * Lighten a color by a percentage
 * @param {string} hex - Hex color
 * @param {number} percent - Percentage to lighten (0-100)
 * @returns {string} Lightened hex color
 */
export function lighten(hex, percent) {
  const { r, g, b } = hexToRgb(hex);
  const factor = percent / 100;
  return rgbToHex(
    r + (255 - r) * factor,
    g + (255 - g) * factor,
    b + (255 - b) * factor
  );
}

/**
 * Blend two colors
 * @param {string} hex1 - First hex color
 * @param {string} hex2 - Second hex color
 * @param {number} ratio - Blend ratio (0 = hex1, 1 = hex2)
 * @returns {string} Blended hex color
 */
export function blend(hex1, hex2, ratio) {
  const c1 = hexToRgb(hex1);
  const c2 = hexToRgb(hex2);
  return rgbToHex(
    c1.r + (c2.r - c1.r) * ratio,
    c1.g + (c2.g - c1.g) * ratio,
    c1.b + (c2.b - c1.b) * ratio
  );
}

// =============================================================================
// GRADIENT TYPES
// =============================================================================

export const GRADIENT_TYPES = {
  "radial-vignette": {
    name: "Radial Vignette",
    description: "Lighter center, darker edges - draws eye to center",
    use_for: ["product-center", "typography-center"],
    type: "radial",
  },

  "linear-top-down": {
    name: "Linear Top-Down",
    description: "Lighter top, darker bottom - creates grounding",
    use_for: ["product-bottom", "text-top"],
    type: "linear",
    angle: 180,
  },

  "linear-bottom-up": {
    name: "Linear Bottom-Up",
    description: "Darker top, lighter bottom",
    use_for: ["product-top", "text-bottom"],
    type: "linear",
    angle: 0,
  },

  "linear-diagonal": {
    name: "Linear Diagonal",
    description: "Corner to corner - dynamic, energetic",
    use_for: ["bold", "sporty", "playful"],
    type: "linear",
    angle: 135,
  },

  "linear-diagonal-reverse": {
    name: "Linear Diagonal Reverse",
    description: "Opposite corner to corner",
    use_for: ["bold", "sporty", "playful"],
    type: "linear",
    angle: 315,
  },

  "linear-horizontal": {
    name: "Linear Horizontal",
    description: "Left to right - guides reading direction",
    use_for: ["product-left", "product-right"],
    type: "linear",
    angle: 90,
  },

  "subtle-solid": {
    name: "Subtle Solid",
    description: "Nearly solid with very subtle variation - clean, elegant",
    use_for: ["luxury", "minimal", "typography-first"],
    type: "radial",
    intensity: 0.1, // Override to very subtle
  },
};

// =============================================================================
// GRADIENT GENERATION
// =============================================================================

/**
 * Generate gradient configuration from brand colors
 * @param {Object} options
 * @param {string} options.gradientType - Key from GRADIENT_TYPES
 * @param {string} options.primaryColor - Primary brand color hex
 * @param {string} options.secondaryColor - Secondary brand color hex (optional)
 * @param {number} options.intensity - Gradient intensity 0.1-0.4 (default 0.25)
 * @param {string} options.scheme - "dark" or "light" (auto-detected if not provided)
 * @returns {Object} Gradient configuration for rendering
 */
export function generateGradient({
  gradientType = "radial-vignette",
  primaryColor = "#1a1a1a",
  secondaryColor = null,
  intensity = 0.25,
  scheme = null,
}) {
  const gradientDef = GRADIENT_TYPES[gradientType] || GRADIENT_TYPES["radial-vignette"];

  // Auto-detect scheme from primary color luminance
  const luminance = getLuminance(primaryColor);
  const effectiveScheme = scheme || (luminance > 0.5 ? "light" : "dark");

  // Use gradient-specific intensity if defined
  const effectiveIntensity = gradientDef.intensity ?? intensity;

  // Calculate gradient end color
  let colorStart = primaryColor;
  let colorEnd;

  if (secondaryColor) {
    // Use secondary color for end
    colorEnd = secondaryColor;
  } else if (effectiveScheme === "dark") {
    // Darken for dark schemes
    colorEnd = darken(primaryColor, effectiveIntensity * 100);
  } else {
    // Lighten for light schemes
    colorEnd = lighten(primaryColor, effectiveIntensity * 100);
  }

  // For vignette effects, reverse the order (center = lighter)
  if (gradientType === "radial-vignette") {
    if (effectiveScheme === "dark") {
      // Dark theme: lighter center, darker edges
      [colorStart, colorEnd] = [colorEnd, colorStart];
    }
    // Light theme: keeps default (start = primary = center)
  }

  return {
    type: gradientDef.type,
    angle: gradientDef.angle || 0,
    center: [0.5, 0.5], // For radial gradients
    colorStart,
    colorEnd,
    intensity: effectiveIntensity,
    luminance: getLuminance(colorStart),
    scheme: effectiveScheme,
  };
}

/**
 * Get gradient for a specific layout type
 * @param {string} layoutKey - Layout template key
 * @param {Object} brandColors - Brand color palette
 * @returns {Object} Gradient configuration
 */
export function getGradientForLayout(layoutKey, brandColors = {}) {
  // Map layouts to gradient types
  const layoutToGradient = {
    "product-center": "radial-vignette",
    "product-left-text-right": "linear-horizontal",
    "product-right-text-left": "linear-horizontal",
    "product-top-text-bottom": "linear-top-down",
    "product-bottom-text-top": "linear-bottom-up",
    "typography-only": "subtle-solid",
    "split-diagonal": "linear-diagonal",
  };

  const gradientType = layoutToGradient[layoutKey] || "radial-vignette";

  return generateGradient({
    gradientType,
    primaryColor: brandColors.primary || "#1a1a1a",
    secondaryColor: brandColors.secondary || null,
    intensity: 0.25,
  });
}

// =============================================================================
// CANVAS RENDERING HELPERS
// =============================================================================

/**
 * Create canvas gradient from configuration
 * @param {CanvasRenderingContext2D} ctx - Canvas 2D context
 * @param {Object} gradient - Gradient configuration from generateGradient
 * @param {number} width - Canvas width
 * @param {number} height - Canvas height
 * @returns {CanvasGradient} Canvas gradient object
 */
export function createCanvasGradient(ctx, gradient, width, height) {
  let canvasGradient;

  if (gradient.type === "radial") {
    // Radial gradient from center
    const centerX = width * gradient.center[0];
    const centerY = height * gradient.center[1];
    const radius = Math.max(width, height) * 0.7;

    canvasGradient = ctx.createRadialGradient(
      centerX,
      centerY,
      0,
      centerX,
      centerY,
      radius
    );
  } else {
    // Linear gradient
    const angle = (gradient.angle * Math.PI) / 180;
    const x1 = width / 2 - Math.cos(angle) * width;
    const y1 = height / 2 - Math.sin(angle) * height;
    const x2 = width / 2 + Math.cos(angle) * width;
    const y2 = height / 2 + Math.sin(angle) * height;

    canvasGradient = ctx.createLinearGradient(x1, y1, x2, y2);
  }

  // Add color stops
  canvasGradient.addColorStop(0, gradient.colorStart);
  canvasGradient.addColorStop(1, gradient.colorEnd);

  return canvasGradient;
}

/**
 * Draw gradient background on canvas
 * @param {CanvasRenderingContext2D} ctx - Canvas 2D context
 * @param {Object} gradient - Gradient configuration
 * @param {number} width - Canvas width
 * @param {number} height - Canvas height
 */
export function drawGradientBackground(ctx, gradient, width, height) {
  const canvasGradient = createCanvasGradient(ctx, gradient, width, height);
  ctx.fillStyle = canvasGradient;
  ctx.fillRect(0, 0, width, height);
}

// =============================================================================
// CSS/SVG EXPORT HELPERS
// =============================================================================

/**
 * Convert gradient to CSS gradient string
 * @param {Object} gradient - Gradient configuration
 * @returns {string} CSS gradient string
 */
export function toCssGradient(gradient) {
  if (gradient.type === "radial") {
    return `radial-gradient(circle at 50% 50%, ${gradient.colorStart} 0%, ${gradient.colorEnd} 100%)`;
  } else {
    return `linear-gradient(${gradient.angle}deg, ${gradient.colorStart} 0%, ${gradient.colorEnd} 100%)`;
  }
}

// Export gradient type keys for UI selection
export const GRADIENT_TYPE_OPTIONS = Object.entries(GRADIENT_TYPES).map(
  ([key, def]) => ({
    key,
    name: def.name,
    description: def.description,
    use_for: def.use_for,
  })
);
