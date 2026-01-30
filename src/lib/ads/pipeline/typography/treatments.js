/**
 * Typography Treatments
 *
 * The 12 core typography techniques that make ads look designed.
 * Each technique transforms text from "typed" to "crafted".
 */

/**
 * Treatment types
 */
export const TREATMENTS = {
  EQUAL_WIDTH: "equal_width",
  TEXT_BEHIND: "text_behind",
  SHADOW: "shadow",
  REFLECTION: "reflection",
  MIXED_FONTS: "mixed_fonts",
  MIXED_COLORS: "mixed_colors",
  MIXED_WEIGHTS: "mixed_weights",
  MIXED_CASE: "mixed_case",
  CURVED: "curved",
  SPACED_OUT: "spaced_out",
  TIGHT_LINE_HEIGHT: "tight_line_height",
  OUTLINE: "outline",
  GRADIENT_FILL: "gradient_fill",
  LONG_SHADOW: "long_shadow",     // Extended shadow at 45° angle
  NEON_GLOW: "neon_glow",         // Bright colored outer glow
};

/**
 * Treatment compatibility matrix
 * Some treatments work well together, others clash
 */
export const TREATMENT_COMPATIBILITY = {
  [TREATMENTS.EQUAL_WIDTH]: {
    works_with: [
      TREATMENTS.TIGHT_LINE_HEIGHT,
      TREATMENTS.MIXED_COLORS,
      TREATMENTS.MIXED_WEIGHTS,
      TREATMENTS.SHADOW,
    ],
    conflicts_with: [TREATMENTS.CURVED],
  },
  [TREATMENTS.TEXT_BEHIND]: {
    works_with: [
      TREATMENTS.SHADOW,
      TREATMENTS.MIXED_COLORS,
      TREATMENTS.TIGHT_LINE_HEIGHT,
    ],
    conflicts_with: [TREATMENTS.REFLECTION, TREATMENTS.CURVED],
  },
  [TREATMENTS.SHADOW]: {
    works_with: [
      TREATMENTS.MIXED_COLORS,
      TREATMENTS.MIXED_WEIGHTS,
      TREATMENTS.TIGHT_LINE_HEIGHT,
      TREATMENTS.TEXT_BEHIND,
    ],
    conflicts_with: [TREATMENTS.OUTLINE],
  },
  [TREATMENTS.REFLECTION]: {
    works_with: [TREATMENTS.SPACED_OUT],
    conflicts_with: [TREATMENTS.TEXT_BEHIND, TREATMENTS.CURVED],
    premium_only: true,
  },
  [TREATMENTS.MIXED_FONTS]: {
    works_with: [
      TREATMENTS.MIXED_COLORS,
      TREATMENTS.MIXED_CASE,
      TREATMENTS.TIGHT_LINE_HEIGHT,
    ],
    conflicts_with: [],
  },
  [TREATMENTS.MIXED_COLORS]: {
    works_with: [
      TREATMENTS.MIXED_FONTS,
      TREATMENTS.MIXED_WEIGHTS,
      TREATMENTS.SHADOW,
      TREATMENTS.TIGHT_LINE_HEIGHT,
    ],
    conflicts_with: [],
  },
  [TREATMENTS.MIXED_WEIGHTS]: {
    works_with: [
      TREATMENTS.MIXED_COLORS,
      TREATMENTS.TIGHT_LINE_HEIGHT,
      TREATMENTS.SHADOW,
    ],
    conflicts_with: [],
  },
  [TREATMENTS.MIXED_CASE]: {
    works_with: [
      TREATMENTS.MIXED_FONTS,
      TREATMENTS.MIXED_COLORS,
      TREATMENTS.TIGHT_LINE_HEIGHT,
    ],
    conflicts_with: [],
  },
  [TREATMENTS.CURVED]: {
    works_with: [TREATMENTS.SPACED_OUT],
    conflicts_with: [
      TREATMENTS.EQUAL_WIDTH,
      TREATMENTS.TEXT_BEHIND,
      TREATMENTS.REFLECTION,
    ],
    use_sparingly: true,
  },
  [TREATMENTS.SPACED_OUT]: {
    works_with: [TREATMENTS.CURVED, TREATMENTS.MIXED_CASE],
    conflicts_with: [TREATMENTS.TIGHT_LINE_HEIGHT],
    premium_only: true,
  },
  [TREATMENTS.TIGHT_LINE_HEIGHT]: {
    works_with: [
      TREATMENTS.EQUAL_WIDTH,
      TREATMENTS.MIXED_COLORS,
      TREATMENTS.MIXED_WEIGHTS,
      TREATMENTS.SHADOW,
    ],
    conflicts_with: [TREATMENTS.SPACED_OUT],
  },
  [TREATMENTS.OUTLINE]: {
    works_with: [TREATMENTS.MIXED_COLORS, TREATMENTS.MIXED_CASE],
    conflicts_with: [TREATMENTS.SHADOW, TREATMENTS.REFLECTION],
  },
  [TREATMENTS.GRADIENT_FILL]: {
    works_with: [TREATMENTS.SHADOW, TREATMENTS.MIXED_WEIGHTS, TREATMENTS.TIGHT_LINE_HEIGHT],
    conflicts_with: [TREATMENTS.OUTLINE, TREATMENTS.MIXED_COLORS],
    premium_only: true,
  },
  [TREATMENTS.LONG_SHADOW]: {
    works_with: [TREATMENTS.MIXED_COLORS, TREATMENTS.TIGHT_LINE_HEIGHT, TREATMENTS.MIXED_WEIGHTS],
    conflicts_with: [TREATMENTS.SHADOW, TREATMENTS.REFLECTION, TREATMENTS.NEON_GLOW],
    energetic_only: true,
  },
  [TREATMENTS.NEON_GLOW]: {
    works_with: [TREATMENTS.TIGHT_LINE_HEIGHT, TREATMENTS.MIXED_COLORS],
    conflicts_with: [TREATMENTS.SHADOW, TREATMENTS.LONG_SHADOW, TREATMENTS.REFLECTION],
    energetic_only: true,
  },
};

/**
 * Default treatment specs
 */
export const DEFAULT_SPECS = {
  shadow: {
    color: "rgba(0, 0, 0, 0.25)",
    blur: 20,
    offsetX: 0,
    offsetY: 4,
  },
  outline: {
    width: 2,
    color: "#FFFFFF",
  },
  reflection: {
    opacity: 0.2,
    fadeHeight: 0.5, // percentage of text height
  },
  letterSpacing: {
    tight: "0",           // Changed: was -0.03em, now 0 (no overlap risk)
    snug: "-0.01em",      // New: very subtle tightening that's safe
    normal: "0",
    wide: "0.1em",
    ultra_wide: "0.3em",
  },
  lineHeight: {
    tight: 0.9,
    normal: 1.2,
    loose: 1.5,
  },
  gradient: {
    direction: "vertical", // vertical, horizontal, diagonal
    colors: ["#FFFFFF", "#CCCCCC"],
  },
  longShadow: {
    angle: 45,              // degrees
    length: 15,             // number of shadow layers
    color: "rgba(0, 0, 0, 0.8)",
    fadeToTransparent: true,
  },
  neonGlow: {
    color: "#00FFFF",       // cyan by default, should use accent color
    blur: 20,
    intensity: 3,           // number of glow layers for brightness
  },
};

/**
 * Apply equal width treatment
 * Makes lines form a visual block
 *
 * @param {Object[]} lines - Array of line objects with text
 * @param {number} targetWidth - Target width in pixels
 * @returns {Object[]} Lines with calculated sizes
 */
export function applyEqualWidth(lines, targetWidth) {
  if (!lines || lines.length === 0) return lines;

  // Calculate base size from first line
  const baseLine = lines[0];
  const baseCharCount = baseLine.text.length;

  return lines.map((line, index) => {
    const charCount = line.text.length;
    // Scale size inversely with character count
    const sizeRatio = baseCharCount / charCount;
    const calculatedSize = Math.round((line.fontSize || 48) * sizeRatio);

    return {
      ...line,
      fontSize: calculatedSize,
      treatment: TREATMENTS.EQUAL_WIDTH,
    };
  });
}

/**
 * Generate shadow CSS/SVG properties
 *
 * @param {Object} options - Shadow options
 * @returns {Object} Shadow properties
 */
export function generateShadow(options = {}) {
  const {
    color = DEFAULT_SPECS.shadow.color,
    blur = DEFAULT_SPECS.shadow.blur,
    offsetX = DEFAULT_SPECS.shadow.offsetX,
    offsetY = DEFAULT_SPECS.shadow.offsetY,
    lightingDirection = "top-left",
  } = options;

  // Adjust offset based on lighting direction
  const directionOffsets = {
    "top-left": { x: offsetX || 4, y: offsetY || 4 },
    "top-right": { x: -(offsetX || 4), y: offsetY || 4 },
    diffused: { x: 0, y: offsetY || 6 },
    "dramatic-side": { x: offsetX || 8, y: offsetY || 2 },
  };

  const offset = directionOffsets[lightingDirection] || directionOffsets["top-left"];

  return {
    css: `${offset.x}px ${offset.y}px ${blur}px ${color}`,
    svg: {
      dx: offset.x,
      dy: offset.y,
      stdDeviation: blur / 2,
      floodColor: color,
    },
    treatment: TREATMENTS.SHADOW,
  };
}

/**
 * Generate outline/stroke properties
 *
 * @param {Object} options - Outline options
 * @returns {Object} Outline properties
 */
export function generateOutline(options = {}) {
  const {
    width = DEFAULT_SPECS.outline.width,
    color = DEFAULT_SPECS.outline.color,
    fill = "none",
  } = options;

  return {
    css: {
      WebkitTextStroke: `${width}px ${color}`,
      color: fill,
    },
    svg: {
      stroke: color,
      strokeWidth: width,
      fill: fill,
    },
    treatment: TREATMENTS.OUTLINE,
  };
}

/**
 * Calculate reflection properties
 *
 * @param {Object} options - Reflection options
 * @returns {Object} Reflection transformation data
 */
export function generateReflection(options = {}) {
  const {
    opacity = DEFAULT_SPECS.reflection.opacity,
    fadeHeight = DEFAULT_SPECS.reflection.fadeHeight,
  } = options;

  return {
    transform: "scaleY(-1)",
    opacity,
    gradientMask: {
      type: "linear",
      direction: "to bottom",
      stops: [
        { offset: 0, opacity: opacity },
        { offset: fadeHeight, opacity: 0 },
      ],
    },
    treatment: TREATMENTS.REFLECTION,
  };
}

/**
 * Generate letter spacing value
 *
 * @param {string} type - "tight" | "normal" | "wide" | "ultra_wide"
 * @returns {string} Letter spacing CSS value
 */
export function getLetterSpacing(type = "normal") {
  return DEFAULT_SPECS.letterSpacing[type] || DEFAULT_SPECS.letterSpacing.normal;
}

/**
 * Generate line height value
 *
 * @param {string} type - "tight" | "normal" | "loose"
 * @returns {number} Line height value
 */
export function getLineHeight(type = "tight") {
  return DEFAULT_SPECS.lineHeight[type] || DEFAULT_SPECS.lineHeight.normal;
}

/**
 * Pick random items from array
 * @param {any[]} arr - Array to pick from
 * @param {number} count - Number of items to pick
 * @returns {any[]} Selected items
 */
function pickRandom(arr, count) {
  const shuffled = [...arr].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

/**
 * Treatment pools organized by visual impact and brand fit
 */
const TREATMENT_POOLS = {
  // Always-appropriate base treatments
  core: [
    TREATMENTS.MIXED_COLORS,
    TREATMENTS.MIXED_WEIGHTS,
    TREATMENTS.TIGHT_LINE_HEIGHT,
  ],
  // Shadow/depth effects (pick one)
  shadowEffects: [
    TREATMENTS.SHADOW,
    TREATMENTS.LONG_SHADOW,
    TREATMENTS.NEON_GLOW,
  ],
  // Structural treatments
  structural: [
    TREATMENTS.EQUAL_WIDTH,
    TREATMENTS.SPACED_OUT,
  ],
  // Creative/artistic effects
  artistic: [
    TREATMENTS.OUTLINE,
    TREATMENTS.GRADIENT_FILL,
    TREATMENTS.CURVED,
    TREATMENTS.REFLECTION,
  ],
  // Text variation treatments
  variation: [
    TREATMENTS.MIXED_FONTS,
    TREATMENTS.MIXED_CASE,
  ],
  // Integration treatments
  integration: [
    TREATMENTS.TEXT_BEHIND,
  ],
};

/**
 * Energy-based treatment preferences
 */
const ENERGY_PREFERENCES = {
  bold: {
    preferShadow: [TREATMENTS.LONG_SHADOW, TREATMENTS.SHADOW],
    preferArtistic: [TREATMENTS.OUTLINE, TREATMENTS.GRADIENT_FILL],
    avoidTreatments: [TREATMENTS.REFLECTION, TREATMENTS.SPACED_OUT],
    structuralChance: 0.6,
    artisticChance: 0.5,
  },
  energetic: {
    preferShadow: [TREATMENTS.NEON_GLOW, TREATMENTS.LONG_SHADOW],
    preferArtistic: [TREATMENTS.OUTLINE, TREATMENTS.CURVED],
    avoidTreatments: [TREATMENTS.REFLECTION],
    structuralChance: 0.5,
    artisticChance: 0.6,
  },
  premium: {
    preferShadow: [TREATMENTS.SHADOW],
    preferArtistic: [TREATMENTS.REFLECTION, TREATMENTS.GRADIENT_FILL],
    avoidTreatments: [TREATMENTS.NEON_GLOW, TREATMENTS.CURVED],
    structuralChance: 0.7,
    artisticChance: 0.6,
  },
  elegant: {
    preferShadow: [TREATMENTS.SHADOW],
    preferArtistic: [TREATMENTS.REFLECTION, TREATMENTS.GRADIENT_FILL],
    avoidTreatments: [TREATMENTS.NEON_GLOW, TREATMENTS.OUTLINE, TREATMENTS.CURVED],
    structuralChance: 0.8,
    artisticChance: 0.5,
  },
  playful: {
    preferShadow: [TREATMENTS.NEON_GLOW, TREATMENTS.SHADOW],
    preferArtistic: [TREATMENTS.CURVED, TREATMENTS.OUTLINE],
    avoidTreatments: [TREATMENTS.REFLECTION],
    structuralChance: 0.3,
    artisticChance: 0.7,
  },
  moderate: {
    preferShadow: [TREATMENTS.SHADOW, TREATMENTS.LONG_SHADOW],
    preferArtistic: [TREATMENTS.GRADIENT_FILL, TREATMENTS.OUTLINE],
    avoidTreatments: [],
    structuralChance: 0.4,
    artisticChance: 0.4,
  },
};

/**
 * Suggest treatments based on brand energy, copy style, and ad goal
 * Now with much more variety and randomization
 *
 * @param {Object} params - Brand and copy parameters
 * @returns {string[]} Suggested treatments
 */
export function suggestTreatments({
  brandEnergy = "moderate",
  copyLength = "short",
  hasHero = true,
  isPremium = false,
  adGoal = "awareness",    // awareness, conversion, engagement
  copyStyle = "neutral",   // urgent, elegant, playful, bold
}) {
  const suggestions = [];
  const prefs = ENERGY_PREFERENCES[brandEnergy] || ENERGY_PREFERENCES.moderate;

  // 1. Always include tight line height for headlines
  suggestions.push(TREATMENTS.TIGHT_LINE_HEIGHT);

  // 2. Always include mixed colors (hero word emphasis)
  suggestions.push(TREATMENTS.MIXED_COLORS);

  // 3. Pick a shadow/depth effect based on energy preference
  const shadowPool = prefs.preferShadow.filter(t => !prefs.avoidTreatments.includes(t));
  if (shadowPool.length > 0) {
    const shadowChoice = shadowPool[Math.floor(Math.random() * shadowPool.length)];
    suggestions.push(shadowChoice);
  }

  // 4. Maybe add a structural treatment (equal width or spaced out)
  if (Math.random() < prefs.structuralChance) {
    if (brandEnergy === "premium" || brandEnergy === "elegant") {
      suggestions.push(TREATMENTS.SPACED_OUT);
    } else if (copyLength === "short") {
      suggestions.push(TREATMENTS.EQUAL_WIDTH);
    }
  }

  // 5. Maybe add an artistic treatment
  if (Math.random() < prefs.artisticChance) {
    const artisticPool = prefs.preferArtistic.filter(t => !prefs.avoidTreatments.includes(t));
    if (artisticPool.length > 0) {
      const artisticChoice = artisticPool[Math.floor(Math.random() * artisticPool.length)];
      suggestions.push(artisticChoice);
    }
  }

  // 6. Copy style overrides
  if (copyStyle === "urgent" || adGoal === "conversion") {
    // Urgent/conversion copy benefits from bold treatments
    if (!suggestions.includes(TREATMENTS.MIXED_WEIGHTS)) {
      suggestions.push(TREATMENTS.MIXED_WEIGHTS);
    }
  }

  if (copyStyle === "elegant") {
    // Override with elegant treatments
    if (!suggestions.includes(TREATMENTS.SPACED_OUT) && Math.random() > 0.5) {
      suggestions.push(TREATMENTS.SPACED_OUT);
    }
  }

  // 7. Add text behind product if hero image present (30% chance)
  if (hasHero && Math.random() < 0.3) {
    suggestions.push(TREATMENTS.TEXT_BEHIND);
  }

  // 8. Small chance of mixed fonts for variety (15%)
  if (Math.random() < 0.15 && !prefs.avoidTreatments.includes(TREATMENTS.MIXED_FONTS)) {
    suggestions.push(TREATMENTS.MIXED_FONTS);
  }

  // 9. Small chance of mixed case for playful brands (20% for playful, 5% others)
  const mixedCaseChance = brandEnergy === "playful" ? 0.2 : 0.05;
  if (Math.random() < mixedCaseChance) {
    suggestions.push(TREATMENTS.MIXED_CASE);
  }

  // 10. Premium brands get reflection more often
  if (isPremium && Math.random() < 0.4 && !prefs.avoidTreatments.includes(TREATMENTS.REFLECTION)) {
    suggestions.push(TREATMENTS.REFLECTION);
  }

  // Ensure we have at least 3 treatments, max 6
  const filtered = filterConflicts(suggestions);

  // If we have fewer than 3, add from core pool
  if (filtered.length < 3) {
    const missing = 3 - filtered.length;
    const available = TREATMENT_POOLS.core.filter(t => !filtered.includes(t));
    const extras = pickRandom(available, missing);
    filtered.push(...extras);
  }

  // If we have more than 6, trim to best 6
  if (filtered.length > 6) {
    return filtered.slice(0, 6);
  }

  return filterConflicts(filtered);
}

/**
 * Filter out conflicting treatments
 *
 * @param {string[]} treatments - List of treatments
 * @returns {string[]} Filtered treatments without conflicts
 */
export function filterConflicts(treatments) {
  const result = [];

  for (const treatment of treatments) {
    const compat = TREATMENT_COMPATIBILITY[treatment];
    if (!compat) {
      result.push(treatment);
      continue;
    }

    // Check if any existing treatment conflicts
    const hasConflict = result.some((existing) =>
      compat.conflicts_with?.includes(existing)
    );

    if (!hasConflict) {
      result.push(treatment);
    }
  }

  return result;
}

/**
 * Generate gradient fill for SVG text
 *
 * @param {Object} options - Gradient options
 * @param {string[]} options.colors - Array of color stops
 * @param {string} options.direction - "vertical" | "horizontal" | "diagonal"
 * @param {string} options.id - Unique ID for the gradient
 * @returns {Object} Gradient SVG definition and fill reference
 */
export function generateGradientFill(options = {}) {
  const {
    colors = DEFAULT_SPECS.gradient.colors,
    direction = DEFAULT_SPECS.gradient.direction,
    id = `gradient-${Math.random().toString(36).substr(2, 9)}`,
  } = options;

  // Direction to SVG coordinates
  const gradientCoords = {
    vertical: { x1: "0%", y1: "0%", x2: "0%", y2: "100%" },
    horizontal: { x1: "0%", y1: "0%", x2: "100%", y2: "0%" },
    diagonal: { x1: "0%", y1: "0%", x2: "100%", y2: "100%" },
    "diagonal-reverse": { x1: "100%", y1: "0%", x2: "0%", y2: "100%" },
  };

  const coords = gradientCoords[direction] || gradientCoords.vertical;

  // Generate stop elements
  const stops = colors.map((color, i) => {
    const offset = (i / (colors.length - 1)) * 100;
    return `<stop offset="${offset}%" stop-color="${color}"/>`;
  }).join("\n        ");

  // SVG gradient definition
  const svgDef = `
      <linearGradient id="${id}" x1="${coords.x1}" y1="${coords.y1}" x2="${coords.x2}" y2="${coords.y2}">
        ${stops}
      </linearGradient>`;

  return {
    svgDef,
    fill: `url(#${id})`,
    id,
    colors,
    direction,
    treatment: TREATMENTS.GRADIENT_FILL,
  };
}

/**
 * Generate scaled shadow based on font size
 * Larger text needs proportionally larger shadows
 *
 * @param {Object} options - Shadow options
 * @param {number} options.fontSize - Font size in pixels
 * @param {string} options.lightingDirection - Lighting direction
 * @returns {Object} Scaled shadow properties
 */
export function generateScaledShadow(options = {}) {
  const {
    fontSize = 48,
    color = DEFAULT_SPECS.shadow.color,
    lightingDirection = "top-left",
  } = options;

  // Scale shadow relative to font size
  const blur = Math.round(fontSize * 0.35); // ~35% of font size
  const offsetBase = Math.round(fontSize * 0.08); // ~8% of font size

  // Direction-based offsets
  const directionOffsets = {
    "top-left": { x: offsetBase, y: offsetBase },
    "top-right": { x: -offsetBase, y: offsetBase },
    diffused: { x: 0, y: Math.round(fontSize * 0.12) },
    "dramatic-side": { x: Math.round(fontSize * 0.15), y: Math.round(fontSize * 0.04) },
  };

  const offset = directionOffsets[lightingDirection] || directionOffsets["top-left"];

  return {
    css: `${offset.x}px ${offset.y}px ${blur}px ${color}`,
    svg: {
      dx: offset.x,
      dy: offset.y,
      stdDeviation: blur / 2,
      floodColor: color,
    },
    fontSize,
    treatment: TREATMENTS.SHADOW,
  };
}

/**
 * Generate scaled outline based on font size
 *
 * @param {Object} options - Outline options
 * @param {number} options.fontSize - Font size in pixels
 * @param {string} options.color - Stroke color
 * @returns {Object} Scaled outline properties
 */
export function generateScaledOutline(options = {}) {
  const {
    fontSize = 48,
    color = DEFAULT_SPECS.outline.color,
    fill = "none",
  } = options;

  // Scale outline width relative to font size
  const width = Math.max(1, Math.round(fontSize * 0.04)); // ~4% of font size

  return {
    css: {
      WebkitTextStroke: `${width}px ${color}`,
      color: fill,
    },
    svg: {
      stroke: color,
      strokeWidth: width,
      fill: fill,
    },
    fontSize,
    treatment: TREATMENTS.OUTLINE,
  };
}

/**
 * Generate long shadow effect
 * Creates an extended shadow at a 45° angle - popular in modern design
 *
 * @param {Object} options - Long shadow options
 * @param {number} options.fontSize - Font size in pixels
 * @param {string} options.color - Shadow color (use darker shade of text or background)
 * @param {number} options.angle - Shadow angle in degrees (default 45)
 * @param {number} options.length - Number of shadow layers (default 15)
 * @param {boolean} options.fadeToTransparent - Whether shadow fades to transparent
 * @returns {Object} Long shadow CSS and SVG properties
 */
export function generateLongShadow(options = {}) {
  const {
    fontSize = 48,
    color = DEFAULT_SPECS.longShadow.color,
    angle = DEFAULT_SPECS.longShadow.angle,
    length = DEFAULT_SPECS.longShadow.length,
    fadeToTransparent = DEFAULT_SPECS.longShadow.fadeToTransparent,
  } = options;

  // Scale length based on font size
  const scaledLength = Math.round(length * (fontSize / 48));

  // Calculate x and y offsets based on angle
  const angleRad = (angle * Math.PI) / 180;
  const dx = Math.cos(angleRad);
  const dy = Math.sin(angleRad);

  // Generate multiple shadow layers
  const shadows = [];
  for (let i = 1; i <= scaledLength; i++) {
    const x = Math.round(dx * i);
    const y = Math.round(dy * i);

    // Calculate opacity for fade effect
    let shadowColor = color;
    if (fadeToTransparent) {
      const opacity = 1 - (i / scaledLength) * 0.7; // Fade from 1.0 to 0.3
      // Convert color to rgba with opacity
      if (color.startsWith("rgba")) {
        shadowColor = color.replace(/[\d.]+\)$/, `${opacity.toFixed(2)})`);
      } else if (color.startsWith("#")) {
        const hex = color.slice(1);
        const r = parseInt(hex.substring(0, 2), 16);
        const g = parseInt(hex.substring(2, 4), 16);
        const b = parseInt(hex.substring(4, 6), 16);
        shadowColor = `rgba(${r}, ${g}, ${b}, ${opacity.toFixed(2)})`;
      }
    }

    shadows.push(`${x}px ${y}px 0px ${shadowColor}`);
  }

  return {
    css: shadows.join(", "),
    svg: {
      // For SVG, we'll create multiple text elements offset
      layers: shadows.map((_, i) => ({
        dx: Math.round(dx * (i + 1)),
        dy: Math.round(dy * (i + 1)),
        opacity: fadeToTransparent ? 1 - ((i + 1) / scaledLength) * 0.7 : 1,
      })),
      color,
    },
    angle,
    length: scaledLength,
    fontSize,
    treatment: TREATMENTS.LONG_SHADOW,
  };
}

/**
 * Generate neon glow effect
 * Creates a bright, glowing outline around text - great for energetic brands
 *
 * @param {Object} options - Neon glow options
 * @param {number} options.fontSize - Font size in pixels
 * @param {string} options.color - Glow color (should be bright/saturated)
 * @param {number} options.blur - Blur radius
 * @param {number} options.intensity - Number of glow layers (1-5)
 * @returns {Object} Neon glow CSS and SVG properties
 */
export function generateNeonGlow(options = {}) {
  const {
    fontSize = 48,
    color = DEFAULT_SPECS.neonGlow.color,
    blur = DEFAULT_SPECS.neonGlow.blur,
    intensity = DEFAULT_SPECS.neonGlow.intensity,
  } = options;

  // Scale blur based on font size
  const scaledBlur = Math.round(blur * (fontSize / 48));

  // Generate multiple glow layers for brightness
  const glowLayers = [];
  for (let i = 0; i < intensity; i++) {
    const layerBlur = scaledBlur * (1 + i * 0.5); // Increasing blur
    glowLayers.push(`0 0 ${layerBlur}px ${color}`);
  }

  // Add a bright white core glow
  glowLayers.unshift(`0 0 ${Math.round(scaledBlur * 0.3)}px white`);

  return {
    css: glowLayers.join(", "),
    svg: {
      // For SVG, use feGaussianBlur filter
      filters: glowLayers.map((_, i) => ({
        blur: scaledBlur * (1 + i * 0.5),
        color: i === 0 ? "white" : color,
      })),
    },
    color,
    blur: scaledBlur,
    intensity,
    fontSize,
    treatment: TREATMENTS.NEON_GLOW,
  };
}

/**
 * Generate shadow with color matching to background
 * Creates a shadow using a darker shade of the background color
 *
 * @param {Object} options - Shadow options
 * @param {number} options.fontSize - Font size in pixels
 * @param {string} options.backgroundColor - Dominant background color
 * @param {string} options.lightingDirection - Lighting direction
 * @returns {Object} Color-matched shadow properties
 */
export function generateColorMatchedShadow(options = {}) {
  const {
    fontSize = 48,
    backgroundColor = "#888888",
    lightingDirection = "top-left",
  } = options;

  // Parse the background color and darken it
  let shadowColor;
  if (backgroundColor.startsWith("#")) {
    const hex = backgroundColor.slice(1);
    const r = Math.max(0, parseInt(hex.substring(0, 2), 16) - 80);
    const g = Math.max(0, parseInt(hex.substring(2, 4), 16) - 80);
    const b = Math.max(0, parseInt(hex.substring(4, 6), 16) - 80);
    shadowColor = `rgba(${r}, ${g}, ${b}, 0.5)`;
  } else {
    shadowColor = "rgba(0, 0, 0, 0.35)";
  }

  // Use the scaled shadow generator with the matched color
  return generateScaledShadow({
    fontSize,
    color: shadowColor,
    lightingDirection,
  });
}

/**
 * Validate letter spacing won't cause overflow
 *
 * @param {string} text - Text content
 * @param {number} fontSize - Font size
 * @param {string} spacing - Letter spacing value
 * @param {number} maxWidth - Maximum allowed width
 * @returns {string} Safe letter spacing value
 */
export function validateLetterSpacing(text, fontSize, spacing, maxWidth) {
  const spaceValue = parseLetterSpacing(spacing, fontSize);
  const charWidth = fontSize * 0.55; // Approximate average character width
  const totalWidth = text.length * (charWidth + spaceValue);

  if (totalWidth > maxWidth) {
    // Calculate safe spacing
    const safeSpacePerChar = (maxWidth / text.length) - charWidth;
    const safeSpacing = `${(safeSpacePerChar / fontSize).toFixed(3)}em`;

    console.warn(`[Typography] Letter spacing would overflow (${totalWidth}px > ${maxWidth}px). Adjusted from ${spacing} to ${safeSpacing}`);
    return safeSpacing;
  }

  return spacing;
}

/**
 * Parse letter spacing to pixels
 *
 * @param {string} spacing - Letter spacing value (em, px, or preset name)
 * @param {number} fontSize - Font size for em calculations
 * @returns {number} Spacing in pixels
 */
function parseLetterSpacing(spacing, fontSize) {
  // If it's a preset name
  if (DEFAULT_SPECS.letterSpacing[spacing]) {
    spacing = DEFAULT_SPECS.letterSpacing[spacing];
  }

  if (!spacing || spacing === "0" || spacing === "normal") {
    return 0;
  }

  if (spacing.endsWith("em")) {
    const em = parseFloat(spacing);
    return em * fontSize;
  }

  if (spacing.endsWith("px")) {
    return parseFloat(spacing);
  }

  return 0;
}

/**
 * Get treatment metadata for logging/debugging
 *
 * @param {string} treatment - Treatment type
 * @returns {Object} Treatment info
 */
export function getTreatmentInfo(treatment) {
  const info = {
    [TREATMENTS.EQUAL_WIDTH]: {
      name: "Equal Width Lines",
      description: "Lines form a visual block, not ragged edges",
      complexity: "medium",
    },
    [TREATMENTS.TEXT_BEHIND]: {
      name: "Text Behind Product",
      description: "Part of text is obscured by product, creates depth",
      complexity: "high",
    },
    [TREATMENTS.SHADOW]: {
      name: "Text Shadow",
      description: "Key words get lifted off the page",
      complexity: "low",
    },
    [TREATMENTS.REFLECTION]: {
      name: "Text Reflection",
      description: "Text mirrors below with fade",
      complexity: "medium",
    },
    [TREATMENTS.MIXED_FONTS]: {
      name: "Mixed Fonts",
      description: "Different fonts for different words",
      complexity: "medium",
    },
    [TREATMENTS.MIXED_COLORS]: {
      name: "Mixed Colors",
      description: "Key words in accent colors",
      complexity: "low",
    },
    [TREATMENTS.MIXED_WEIGHTS]: {
      name: "Mixed Weights",
      description: "Extreme weight contrast in same headline",
      complexity: "low",
    },
    [TREATMENTS.MIXED_CASE]: {
      name: "Mixed Case",
      description: "Uppercase and lowercase in same headline",
      complexity: "low",
    },
    [TREATMENTS.CURVED]: {
      name: "Curved/Arc Text",
      description: "Text follows a curved path",
      complexity: "high",
    },
    [TREATMENTS.SPACED_OUT]: {
      name: "Wide Letter Spacing",
      description: "S P A C E D   O U T lettering on key word",
      complexity: "low",
    },
    [TREATMENTS.TIGHT_LINE_HEIGHT]: {
      name: "Tight Line Height",
      description: "Lines almost touching, creates visual block",
      complexity: "low",
    },
    [TREATMENTS.OUTLINE]: {
      name: "Outline/Stroke Text",
      description: "Text with stroke, no fill or both",
      complexity: "low",
    },
    [TREATMENTS.GRADIENT_FILL]: {
      name: "Gradient Fill",
      description: "Text filled with color gradient",
      complexity: "medium",
    },
    [TREATMENTS.LONG_SHADOW]: {
      name: "Long Shadow",
      description: "Extended 45° shadow for modern depth effect",
      complexity: "medium",
    },
    [TREATMENTS.NEON_GLOW]: {
      name: "Neon Glow",
      description: "Bright colored glow around text",
      complexity: "medium",
    },
  };

  return info[treatment] || { name: treatment, description: "Unknown treatment" };
}
