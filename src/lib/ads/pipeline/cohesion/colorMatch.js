/**
 * Color Temperature Matching
 *
 * Ensures consistent color temperature across all layers.
 * This prevents the "cold product on warm background" disconnect.
 */

import sharp from "sharp";

/**
 * Color temperature presets
 */
export const COLOR_TEMPS = {
  warm: {
    red: 1.08,
    blue: 0.92,
    description: "Warm, golden tones",
  },
  neutral: {
    red: 1.0,
    blue: 1.0,
    description: "Balanced, no shift",
  },
  cool: {
    red: 0.92,
    blue: 1.08,
    description: "Cool, blue tones",
  },
  golden_hour: {
    red: 1.12,
    blue: 0.85,
    description: "Strong warm, sunset feel",
  },
  twilight: {
    red: 0.9,
    blue: 1.15,
    description: "Strong cool, evening feel",
  },
};

/**
 * Analyze dominant color temperature of an image
 *
 * @param {Buffer} imageBuffer - Image to analyze
 * @returns {Promise<Object>} Color temperature analysis
 */
export async function analyzeColorTemp(imageBuffer) {
  try {
    // Get image statistics
    const stats = await sharp(imageBuffer)
      .stats();

    // Compare red vs blue channel means
    const redMean = stats.channels[0].mean;
    const greenMean = stats.channels[1].mean;
    const blueMean = stats.channels[2].mean;

    // Calculate warmth ratio (red-green vs blue-green)
    const warmth = (redMean - greenMean) - (blueMean - greenMean);

    let temperature = "neutral";
    if (warmth > 15) temperature = "warm";
    else if (warmth > 5) temperature = "slightly_warm";
    else if (warmth < -15) temperature = "cool";
    else if (warmth < -5) temperature = "slightly_cool";

    return {
      temperature,
      warmth,
      channels: {
        red: redMean,
        green: greenMean,
        blue: blueMean,
      },
    };
  } catch (error) {
    console.error("[ColorMatch] Failed to analyze:", error.message);
    return {
      temperature: "neutral",
      warmth: 0,
      channels: {},
    };
  }
}

/**
 * Extract dominant color palette from an image
 * Samples multiple regions to get a representative palette for typography
 *
 * @param {Buffer} imageBuffer - Image to analyze
 * @param {Object} options - Options
 * @param {number} options.numColors - Number of dominant colors to extract (default 5)
 * @param {number} options.sampleSize - Size to resize for sampling (default 100)
 * @returns {Promise<Object>} Palette with dominant colors and derived typography colors
 */
export async function extractPalette(imageBuffer, options = {}) {
  const { numColors = 5, sampleSize = 100 } = options;

  try {
    // Resize for faster processing and get raw pixel data
    const { data, info } = await sharp(imageBuffer)
      .resize(sampleSize, sampleSize, { fit: "cover" })
      .raw()
      .toBuffer({ resolveWithObject: true });

    // Simple color quantization using k-means-like approach
    const pixels = [];
    for (let i = 0; i < data.length; i += 3) {
      pixels.push({
        r: data[i],
        g: data[i + 1],
        b: data[i + 2],
      });
    }

    // Get dominant colors by clustering similar colors
    const dominantColors = clusterColors(pixels, numColors);

    // Sort by brightness (light to dark)
    dominantColors.sort((a, b) => {
      const brightnessA = (a.r + a.g + a.b) / 3;
      const brightnessB = (b.r + b.g + b.b) / 3;
      return brightnessB - brightnessA;
    });

    // Convert to hex strings
    const palette = dominantColors.map((c) => rgbToHex(c.r, c.g, c.b));

    // Derive typography-friendly colors
    const typographyColors = deriveTypographyColors(dominantColors);

    return {
      dominant: palette,
      lightest: palette[0],
      darkest: palette[palette.length - 1],
      typography: typographyColors,
      averageBrightness: dominantColors.reduce((sum, c) => sum + (c.r + c.g + c.b) / 3, 0) / dominantColors.length,
    };
  } catch (error) {
    console.error("[ColorMatch] Failed to extract palette:", error.message);
    return {
      dominant: ["#FFFFFF", "#888888", "#000000"],
      lightest: "#FFFFFF",
      darkest: "#000000",
      typography: {
        textPrimary: "#FFFFFF",
        textSecondary: "rgba(255,255,255,0.8)",
        shadowColor: "rgba(0,0,0,0.4)",
        accentSafe: "#FFFFFF",
      },
      averageBrightness: 128,
    };
  }
}

/**
 * Simple color clustering for palette extraction
 */
function clusterColors(pixels, numClusters) {
  if (pixels.length < numClusters) {
    return pixels;
  }

  // Initialize centroids by sampling evenly
  const step = Math.floor(pixels.length / numClusters);
  let centroids = [];
  for (let i = 0; i < numClusters; i++) {
    centroids.push({ ...pixels[i * step] });
  }

  // Run 5 iterations of k-means
  for (let iter = 0; iter < 5; iter++) {
    // Assign pixels to nearest centroid
    const clusters = centroids.map(() => []);

    for (const pixel of pixels) {
      let minDist = Infinity;
      let nearestIdx = 0;

      for (let i = 0; i < centroids.length; i++) {
        const dist = colorDistance(pixel, centroids[i]);
        if (dist < minDist) {
          minDist = dist;
          nearestIdx = i;
        }
      }

      clusters[nearestIdx].push(pixel);
    }

    // Update centroids
    centroids = clusters.map((cluster, i) => {
      if (cluster.length === 0) {
        return centroids[i]; // Keep old centroid if cluster is empty
      }
      return {
        r: Math.round(cluster.reduce((s, p) => s + p.r, 0) / cluster.length),
        g: Math.round(cluster.reduce((s, p) => s + p.g, 0) / cluster.length),
        b: Math.round(cluster.reduce((s, p) => s + p.b, 0) / cluster.length),
      };
    });
  }

  return centroids;
}

/**
 * Calculate color distance (Euclidean in RGB space)
 */
function colorDistance(c1, c2) {
  return Math.sqrt(
    Math.pow(c1.r - c2.r, 2) +
    Math.pow(c1.g - c2.g, 2) +
    Math.pow(c1.b - c2.b, 2)
  );
}

/**
 * Convert RGB to hex
 */
function rgbToHex(r, g, b) {
  return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/**
 * Derive typography-appropriate colors from dominant palette
 */
function deriveTypographyColors(dominantColors) {
  // Calculate average brightness
  const avgBrightness = dominantColors.reduce((sum, c) => sum + (c.r + c.g + c.b) / 3, 0) / dominantColors.length;

  // Determine if background is light or dark
  const isLight = avgBrightness > 128;

  // Find the darkest and lightest colors
  const sorted = [...dominantColors].sort((a, b) => {
    return (a.r + a.g + a.b) - (b.r + b.g + b.b);
  });
  const darkest = sorted[0];
  const lightest = sorted[sorted.length - 1];

  // Text colors based on background brightness
  let textPrimary, textSecondary, shadowColor;

  if (isLight) {
    // Light background: use dark text
    textPrimary = rgbToHex(
      Math.min(darkest.r + 20, 60),
      Math.min(darkest.g + 20, 60),
      Math.min(darkest.b + 20, 60)
    );
    textSecondary = `rgba(${darkest.r}, ${darkest.g}, ${darkest.b}, 0.7)`;
    // Shadow should be darker version of dominant color
    shadowColor = `rgba(${Math.max(0, darkest.r - 30)}, ${Math.max(0, darkest.g - 30)}, ${Math.max(0, darkest.b - 30)}, 0.3)`;
  } else {
    // Dark background: use light text
    textPrimary = rgbToHex(
      Math.max(lightest.r - 20, 200),
      Math.max(lightest.g - 20, 200),
      Math.max(lightest.b - 20, 200)
    );
    textSecondary = `rgba(${lightest.r}, ${lightest.g}, ${lightest.b}, 0.85)`;
    // Shadow should be very dark version of dominant
    shadowColor = `rgba(${Math.max(0, darkest.r - 50)}, ${Math.max(0, darkest.g - 50)}, ${Math.max(0, darkest.b - 50)}, 0.5)`;
  }

  // Find a color that would work well as accent (most saturated)
  const mostSaturated = dominantColors.reduce((best, c) => {
    const satA = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
    const satB = Math.max(best.r, best.g, best.b) - Math.min(best.r, best.g, best.b);
    return satA > satB ? c : best;
  });
  const accentSafe = rgbToHex(mostSaturated.r, mostSaturated.g, mostSaturated.b);

  return {
    textPrimary,
    textSecondary,
    shadowColor,
    accentSafe,
    isLightBackground: isLight,
  };
}

/**
 * Match color temperature of layer to target
 *
 * @param {Buffer} layerBuffer - Layer to adjust
 * @param {Object} targetTemp - Target color analysis
 * @param {number} intensity - How strongly to match (0-1)
 * @returns {Promise<Buffer>} Color-matched layer
 */
export async function matchColorTemp(layerBuffer, targetTemp, intensity = 0.5) {
  try {
    // Analyze current layer
    const currentTemp = await analyzeColorTemp(layerBuffer);

    // Calculate adjustment needed
    const warmthDiff = targetTemp.warmth - currentTemp.warmth;

    // If difference is negligible, return as-is
    if (Math.abs(warmthDiff) < 5) {
      return layerBuffer;
    }

    // Calculate channel multipliers
    // Positive warmth diff means we need to warm the layer
    const adjustment = warmthDiff * intensity * 0.005;

    const redMultiplier = 1 + adjustment;
    const blueMultiplier = 1 - adjustment;

    // Apply adjustment
    const adjusted = await sharp(layerBuffer)
      .recomb([
        [redMultiplier, 0, 0],
        [0, 1, 0],
        [0, 0, blueMultiplier],
      ])
      .png()
      .toBuffer();

    console.log(`[ColorMatch] Adjusted warmth by ${warmthDiff.toFixed(1)} units`);

    return adjusted;
  } catch (error) {
    console.error("[ColorMatch] Failed to match:", error.message);
    return layerBuffer;
  }
}

/**
 * Apply color temperature shift
 *
 * @param {Buffer} imageBuffer - Image to shift
 * @param {string} temperature - Target temperature preset
 * @param {number} intensity - Shift intensity (0-1)
 * @returns {Promise<Buffer>} Temperature-shifted image
 */
export async function applyColorTempShift(imageBuffer, temperature = "neutral", intensity = 0.5) {
  const preset = COLOR_TEMPS[temperature] || COLOR_TEMPS.neutral;

  if (temperature === "neutral") {
    return imageBuffer;
  }

  try {
    // Calculate interpolated multipliers based on intensity
    const redMult = 1 + (preset.red - 1) * intensity;
    const blueMult = 1 + (preset.blue - 1) * intensity;

    const result = await sharp(imageBuffer)
      .recomb([
        [redMult, 0, 0],
        [0, 1, 0],
        [0, 0, blueMult],
      ])
      .png()
      .toBuffer();

    console.log(`[ColorMatch] Applied ${temperature} shift at ${intensity * 100}%`);

    return result;
  } catch (error) {
    console.error("[ColorMatch] Shift failed:", error.message);
    return imageBuffer;
  }
}

/**
 * Analyze luminosity (brightness) of an image
 *
 * @param {Buffer} imageBuffer - Image to analyze
 * @returns {Promise<Object>} Luminosity analysis
 */
export async function analyzeLuminosity(imageBuffer) {
  try {
    const stats = await sharp(imageBuffer).stats();

    // Calculate average luminosity from RGB channels
    // Using simple average for speed, could use perceptual weights (0.299R + 0.587G + 0.114B)
    const avgLuminosity = (
      stats.channels[0].mean +
      stats.channels[1].mean +
      stats.channels[2].mean
    ) / 3 / 255;

    // Also capture standard deviation for contrast info
    const avgStdDev = (
      stats.channels[0].stdev +
      stats.channels[1].stdev +
      stats.channels[2].stdev
    ) / 3;

    return {
      luminosity: avgLuminosity, // 0-1 normalized
      isLight: avgLuminosity > 0.55,
      isDark: avgLuminosity < 0.35,
      contrast: avgStdDev / 128, // Normalized contrast estimate
      raw: {
        mean: avgLuminosity * 255,
        stdev: avgStdDev,
      },
    };
  } catch (error) {
    console.error("[ColorMatch] Failed to analyze luminosity:", error.message);
    return {
      luminosity: 0.5,
      isLight: false,
      isDark: false,
      contrast: 0.5,
    };
  }
}

/**
 * Match luminosity of a layer to a target
 * This prevents dark products on bright backgrounds from looking disconnected
 *
 * @param {Buffer} layerBuffer - Layer to adjust
 * @param {Object} targetLuminosity - Target luminosity analysis (from analyzeLuminosity)
 * @param {number} intensity - How strongly to match (0-1)
 * @returns {Promise<Buffer>} Luminosity-matched layer
 */
export async function matchLuminosity(layerBuffer, targetLuminosity, intensity = 0.3) {
  try {
    const current = await analyzeLuminosity(layerBuffer);

    // Calculate difference (positive = layer is darker than target)
    const diff = targetLuminosity.luminosity - current.luminosity;

    // If difference is small, don't adjust
    if (Math.abs(diff) < 0.05) {
      return layerBuffer;
    }

    // Calculate brightness adjustment
    // Map the difference to a brightness multiplier
    // Positive diff = make brighter, negative diff = make darker
    const adjustment = 1 + (diff * intensity * 0.5);

    // Clamp to reasonable range (0.7 - 1.4)
    const clampedAdjustment = Math.max(0.7, Math.min(1.4, adjustment));

    const adjusted = await sharp(layerBuffer)
      .modulate({ brightness: clampedAdjustment })
      .png()
      .toBuffer();

    console.log(`[ColorMatch] Luminosity adjusted by ${((clampedAdjustment - 1) * 100).toFixed(1)}% (target: ${(targetLuminosity.luminosity * 100).toFixed(0)}%, current: ${(current.luminosity * 100).toFixed(0)}%)`);

    return adjusted;
  } catch (error) {
    console.error("[ColorMatch] Failed to match luminosity:", error.message);
    return layerBuffer;
  }
}

/**
 * Comprehensive layer matching - combines color temperature and luminosity
 *
 * @param {Buffer} layerBuffer - Layer to match
 * @param {Object} backgroundAnalysis - Analysis of background { colorTemp, luminosity }
 * @param {Object} options - Matching options
 * @returns {Promise<Buffer>} Fully matched layer
 */
export async function matchLayerToBackground(layerBuffer, backgroundAnalysis, options = {}) {
  const {
    tempIntensity = 0.4,
    luminosityIntensity = 0.3,
    matchTemp = true,
    matchLum = true,
  } = options;

  let result = layerBuffer;

  // Match color temperature first
  if (matchTemp && backgroundAnalysis.colorTemp) {
    result = await matchColorTemp(result, backgroundAnalysis.colorTemp, tempIntensity);
  }

  // Then match luminosity
  if (matchLum && backgroundAnalysis.luminosity) {
    result = await matchLuminosity(result, backgroundAnalysis.luminosity, luminosityIntensity);
  }

  return result;
}

/**
 * Analyze both color temperature and luminosity of an image
 *
 * @param {Buffer} imageBuffer - Image to analyze
 * @returns {Promise<Object>} Full analysis
 */
export async function analyzeLayer(imageBuffer) {
  const [colorTemp, luminosity] = await Promise.all([
    analyzeColorTemp(imageBuffer),
    analyzeLuminosity(imageBuffer),
  ]);

  return { colorTemp, luminosity };
}

/**
 * Get luminance of a color (0-1)
 * Uses WCAG formula for perceptual accuracy
 *
 * Supports multiple color formats:
 * - Hex: #FFFFFF, #FFF, FFFFFF
 * - RGBA: rgba(255, 255, 255, 0.85)
 * - RGB: rgb(255, 255, 255)
 *
 * @param {string} color - Color string in any supported format
 * @returns {number} Luminance value 0-1
 */
export function getLuminance(color) {
  if (!color || typeof color !== "string") {
    console.warn("[ColorMatch] getLuminance: invalid color input:", color);
    return 0.5; // Return mid-gray luminance as safe fallback
  }

  let r, g, b;

  // Try to parse rgba() or rgb() format
  const rgbaMatch = color.match(/rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*[\d.]+)?\s*\)/i);
  if (rgbaMatch) {
    r = parseInt(rgbaMatch[1], 10) / 255;
    g = parseInt(rgbaMatch[2], 10) / 255;
    b = parseInt(rgbaMatch[3], 10) / 255;
  } else {
    // Assume hex format
    let hex = color.replace("#", "");

    // Handle shorthand hex (#FFF -> #FFFFFF)
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }

    // Validate hex length
    if (hex.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(hex)) {
      console.warn("[ColorMatch] getLuminance: invalid hex color:", color);
      return 0.5; // Return mid-gray luminance as safe fallback
    }

    r = parseInt(hex.substring(0, 2), 16) / 255;
    g = parseInt(hex.substring(2, 4), 16) / 255;
    b = parseInt(hex.substring(4, 6), 16) / 255;
  }

  // Validate parsed values
  if (isNaN(r) || isNaN(g) || isNaN(b)) {
    console.warn("[ColorMatch] getLuminance: failed to parse color:", color);
    return 0.5;
  }

  // Apply gamma correction (sRGB to linear)
  const [rL, gL, bL] = [r, g, b].map((c) => {
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });

  // WCAG luminance formula
  return 0.2126 * rL + 0.7152 * gL + 0.0722 * bL;
}

/**
 * Calculate contrast ratio between two luminance values
 * WCAG AA requires 4.5:1 for normal text, 3:1 for large text
 *
 * @param {number} l1 - First luminance
 * @param {number} l2 - Second luminance
 * @returns {number} Contrast ratio (1-21)
 */
export function getContrastRatio(l1, l2) {
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Sample average luminance from a region of an image buffer
 *
 * @param {Buffer} buffer - Image buffer
 * @param {Object} region - Region to sample { x, y, width, height }
 * @returns {Promise<number>} Average luminance 0-1
 */
export async function sampleBackgroundLuminance(buffer, region) {
  try {
    const stats = await sharp(buffer)
      .extract({
        left: Math.max(0, Math.round(region.x)),
        top: Math.max(0, Math.round(region.y)),
        width: Math.max(1, Math.round(region.width)),
        height: Math.max(1, Math.round(region.height)),
      })
      .stats();

    // Calculate perceptual luminance
    const r = stats.channels[0].mean / 255;
    const g = stats.channels[1].mean / 255;
    const b = stats.channels[2].mean / 255;

    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  } catch (error) {
    console.warn("[ColorMatch] Failed to sample luminance:", error.message);
    return 0.5; // Assume mid-gray on error
  }
}

/**
 * Ensure text has sufficient contrast against background
 * Returns the original color if contrast is OK, or enhancement suggestions
 *
 * @param {string} textColor - Hex color of text
 * @param {number} bgLuminance - Background luminance 0-1
 * @param {Object} options - Options
 * @returns {Object} { color, enhanced, shadow?, outline? }
 */
export function ensureTextContrast(textColor, bgLuminance, options = {}) {
  const { minRatio = 4.5, preferShadow = true, brandColors = [] } = options;

  const textLum = getLuminance(textColor);
  const ratio = getContrastRatio(textLum, bgLuminance);

  // Contrast is already sufficient
  if (ratio >= minRatio) {
    return { color: textColor, enhanced: false, ratio };
  }

  console.log(`[ColorMatch] Low contrast detected (${ratio.toFixed(2)}:1), enhancing text`);

  // Determine if background is light or dark
  const isLightBg = bgLuminance > 0.5;

  // TRY BRAND COLORS FIRST - better than defaulting to black/white
  if (brandColors && brandColors.length > 0) {
    for (const brandColor of brandColors) {
      const colorHex = brandColor.hex || brandColor;
      if (!colorHex) continue;

      const brandLum = getLuminance(colorHex);
      const brandRatio = getContrastRatio(brandLum, bgLuminance);

      if (brandRatio >= minRatio) {
        console.log(`[ColorMatch] Using brand color ${colorHex} for contrast (ratio: ${brandRatio.toFixed(2)}:1)`);
        return {
          color: colorHex,
          enhanced: true,
          ratio: brandRatio,
          reason: "brand_color_contrast",
        };
      }
    }
    console.log(`[ColorMatch] No brand colors met contrast ratio ${minRatio}:1`);
  }

  // TRY ADJUSTING ORIGINAL COLOR LUMINANCE (keep hue/saturation)
  const adjustedColor = adjustColorLuminance(textColor, isLightBg ? 0.15 : 0.85);
  if (adjustedColor) {
    const adjustedLum = getLuminance(adjustedColor);
    const adjustedRatio = getContrastRatio(adjustedLum, bgLuminance);

    if (adjustedRatio >= minRatio) {
      console.log(`[ColorMatch] Adjusted original color to ${adjustedColor} (ratio: ${adjustedRatio.toFixed(2)}:1)`);
      return {
        color: adjustedColor,
        enhanced: true,
        ratio: adjustedRatio,
        reason: "luminance_adjusted",
      };
    }
  }

  // Determine if text is light or dark
  const isLightText = textLum > 0.5;

  // Light text on light background - add dark shadow or darken
  if (isLightText && isLightBg) {
    if (preferShadow) {
      return {
        color: textColor,
        enhanced: true,
        ratio,
        shadow: {
          color: "rgba(0,0,0,0.7)",
          blur: 20,
          offsetX: 0,
          offsetY: 4,
        },
        reason: "light_on_light_shadow",
      };
    }
    // Darken to a dark gray instead of pure black (more refined)
    return {
      color: "#1A1A1A",
      enhanced: true,
      ratio,
      reason: "light_on_light_darkened",
    };
  }

  // Dark text on dark background - switch to off-white
  if (!isLightText && !isLightBg) {
    return {
      color: "#F5F5F5", // Off-white instead of pure white
      enhanced: true,
      ratio,
      shadow: {
        color: "rgba(0,0,0,0.5)",
        blur: 15,
        offsetX: 0,
        offsetY: 3,
      },
      reason: "dark_on_dark_switched",
    };
  }

  // Mixed case - enhance with shadow
  return {
    color: textColor,
    enhanced: true,
    ratio,
    shadow: {
      color: isLightText ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.6)",
      blur: 15,
      offsetX: 0,
      offsetY: 3,
    },
    reason: "contrast_enhanced",
  };
}

/**
 * Adjust a color's luminance while preserving hue and saturation
 *
 * @param {string} hexColor - Hex color to adjust
 * @param {number} targetLuminance - Target luminance (0-1)
 * @returns {string|null} Adjusted hex color or null if failed
 */
function adjustColorLuminance(hexColor, targetLuminance) {
  try {
    // Parse hex to RGB
    const hex = hexColor.replace("#", "");
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);

    // Convert to HSL
    const rNorm = r / 255;
    const gNorm = g / 255;
    const bNorm = b / 255;

    const max = Math.max(rNorm, gNorm, bNorm);
    const min = Math.min(rNorm, gNorm, bNorm);
    const l = (max + min) / 2;

    let h = 0;
    let s = 0;

    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

      switch (max) {
        case rNorm:
          h = ((gNorm - bNorm) / d + (gNorm < bNorm ? 6 : 0)) / 6;
          break;
        case gNorm:
          h = ((bNorm - rNorm) / d + 2) / 6;
          break;
        case bNorm:
          h = ((rNorm - gNorm) / d + 4) / 6;
          break;
      }
    }

    // Adjust lightness toward target (blend 70% toward target)
    const newL = l + (targetLuminance - l) * 0.7;

    // Convert back to RGB
    const hslToRgb = (h, s, l) => {
      let r, g, b;
      if (s === 0) {
        r = g = b = l;
      } else {
        const hue2rgb = (p, q, t) => {
          if (t < 0) t += 1;
          if (t > 1) t -= 1;
          if (t < 1 / 6) return p + (q - p) * 6 * t;
          if (t < 1 / 2) return q;
          if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
          return p;
        };
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        r = hue2rgb(p, q, h + 1 / 3);
        g = hue2rgb(p, q, h);
        b = hue2rgb(p, q, h - 1 / 3);
      }
      return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
    };

    const [newR, newG, newB] = hslToRgb(h, s, newL);
    return `#${newR.toString(16).padStart(2, "0")}${newG.toString(16).padStart(2, "0")}${newB.toString(16).padStart(2, "0")}`;
  } catch (error) {
    console.warn(`[ColorMatch] Failed to adjust luminance for ${hexColor}:`, error.message);
    return null;
  }
}

/**
 * Analyze saturation of an image
 *
 * @param {Buffer} imageBuffer - Image to analyze
 * @returns {Promise<Object>} Saturation analysis
 */
export async function analyzeSaturation(imageBuffer) {
  try {
    const stats = await sharp(imageBuffer).stats();

    // Calculate saturation from RGB variance
    const channels = [stats.channels[0], stats.channels[1], stats.channels[2]];
    const means = channels.map((c) => c.mean);
    const maxMean = Math.max(...means);
    const minMean = Math.min(...means);

    // Saturation approximation: range / max
    const saturation = maxMean > 0 ? (maxMean - minMean) / maxMean : 0;

    return {
      saturation, // 0-1 range
      isVibrant: saturation > 0.4,
      isMuted: saturation < 0.2,
      raw: { maxMean, minMean },
    };
  } catch (error) {
    console.error("[ColorMatch] Failed to analyze saturation:", error.message);
    return {
      saturation: 0.3,
      isVibrant: false,
      isMuted: false,
    };
  }
}

/**
 * Match saturation of a layer to target
 *
 * @param {Buffer} layerBuffer - Layer to adjust
 * @param {Object} targetSat - Target saturation analysis
 * @param {number} intensity - How strongly to match (0-1)
 * @returns {Promise<Buffer>} Saturation-matched layer
 */
export async function matchSaturation(layerBuffer, targetSat, intensity = 0.3) {
  try {
    const currentSat = await analyzeSaturation(layerBuffer);
    const diff = targetSat.saturation - currentSat.saturation;

    if (Math.abs(diff) < 0.1) {
      return layerBuffer;
    }

    // Adjust saturation: 1.0 = no change, >1 = more saturated, <1 = less
    const adjustment = 1 + diff * intensity;
    const clampedAdjustment = Math.max(0.5, Math.min(1.5, adjustment));

    const adjusted = await sharp(layerBuffer)
      .modulate({ saturation: clampedAdjustment })
      .png()
      .toBuffer();

    console.log(`[ColorMatch] Saturation adjusted by ${((clampedAdjustment - 1) * 100).toFixed(1)}%`);

    return adjusted;
  } catch (error) {
    console.error("[ColorMatch] Failed to match saturation:", error.message);
    return layerBuffer;
  }
}

/**
 * Derive ambient shadow color based on color temperature
 * Real shadows inherit ambient color, not pure black
 *
 * @param {Object} colorTemp - Color temperature analysis
 * @returns {Object} Shadow color { r, g, b }
 */
export function deriveAmbientShadowColor(colorTemp) {
  const shadowColors = {
    warm: { r: 45, g: 25, b: 15 },
    slightly_warm: { r: 35, g: 25, b: 20 },
    neutral: { r: 25, g: 25, b: 25 },
    slightly_cool: { r: 20, g: 25, b: 35 },
    cool: { r: 15, g: 25, b: 45 },
  };

  return shadowColors[colorTemp?.temperature] || shadowColors.neutral;
}

/**
 * Full layer analysis - color temp, luminosity, and saturation
 *
 * @param {Buffer} imageBuffer - Image to analyze
 * @returns {Promise<Object>} Complete analysis
 */
export async function analyzeLayerFull(imageBuffer) {
  const [colorTemp, luminosity, saturation] = await Promise.all([
    analyzeColorTemp(imageBuffer),
    analyzeLuminosity(imageBuffer),
    analyzeSaturation(imageBuffer),
  ]);

  return { colorTemp, luminosity, saturation };
}

/**
 * Comprehensive layer matching - temperature, luminosity, and saturation
 *
 * @param {Buffer} layerBuffer - Layer to match
 * @param {Object} backgroundAnalysis - Full background analysis
 * @param {Object} options - Matching options
 * @returns {Promise<Buffer>} Fully matched layer
 */
export async function matchLayerFull(layerBuffer, backgroundAnalysis, options = {}) {
  const {
    tempIntensity = 0.4,
    luminosityIntensity = 0.3,
    saturationIntensity = 0.25,
    matchTemp = true,
    matchLum = true,
    matchSat = true,
  } = options;

  let result = layerBuffer;

  // Match color temperature first
  if (matchTemp && backgroundAnalysis.colorTemp) {
    result = await matchColorTemp(result, backgroundAnalysis.colorTemp, tempIntensity);
  }

  // Then match luminosity
  if (matchLum && backgroundAnalysis.luminosity) {
    result = await matchLuminosity(result, backgroundAnalysis.luminosity, luminosityIntensity);
  }

  // Finally match saturation
  if (matchSat && backgroundAnalysis.saturation) {
    result = await matchSaturation(result, backgroundAnalysis.saturation, saturationIntensity);
  }

  return result;
}

/**
 * Alpha-safe color temperature matching
 *
 * Sharp's recomb() doesn't respect alpha channels - it applies to ALL pixels
 * including transparent ones, causing grey halos on background-removed images.
 *
 * This function separates RGB and Alpha, applies color matching only to RGB,
 * then recombines with original alpha.
 *
 * @param {Buffer} layerBuffer - Layer with alpha channel
 * @param {Object} targetTemp - Target color temperature
 * @param {number} intensity - Matching intensity
 * @returns {Promise<Buffer>} Color-matched layer with preserved alpha
 */
export async function matchColorTempAlphaSafe(layerBuffer, targetTemp, intensity = 0.5) {
  try {
    const metadata = await sharp(layerBuffer).metadata();

    // If no alpha channel, use standard method
    if (!metadata.hasAlpha) {
      return matchColorTemp(layerBuffer, targetTemp, intensity);
    }

    // Extract RGB and Alpha separately
    const rgb = await sharp(layerBuffer).removeAlpha().toBuffer();
    const alpha = await sharp(layerBuffer).extractChannel(3).toBuffer();

    // Apply color temp only to RGB
    const adjustedRgb = await matchColorTemp(rgb, targetTemp, intensity);

    // Recombine with original alpha
    const result = await sharp(adjustedRgb)
      .joinChannel(alpha)
      .png()
      .toBuffer();

    return result;
  } catch (error) {
    console.error("[ColorMatch] Alpha-safe color temp match failed:", error.message);
    return layerBuffer;
  }
}

/**
 * Alpha-safe luminosity matching
 *
 * Sharp's modulate() doesn't respect alpha - it applies brightness to all pixels,
 * making transparent areas visible as grey when darkening.
 *
 * @param {Buffer} layerBuffer - Layer with alpha channel
 * @param {Object} targetLuminosity - Target luminosity
 * @param {number} intensity - Matching intensity
 * @returns {Promise<Buffer>} Luminosity-matched layer with preserved alpha
 */
export async function matchLuminosityAlphaSafe(layerBuffer, targetLuminosity, intensity = 0.3) {
  try {
    const metadata = await sharp(layerBuffer).metadata();

    // If no alpha channel, use standard method
    if (!metadata.hasAlpha) {
      return matchLuminosity(layerBuffer, targetLuminosity, intensity);
    }

    // Extract RGB and Alpha separately
    const rgb = await sharp(layerBuffer).removeAlpha().toBuffer();
    const alpha = await sharp(layerBuffer).extractChannel(3).toBuffer();

    // Apply luminosity only to RGB
    const adjustedRgb = await matchLuminosity(rgb, targetLuminosity, intensity);

    // Recombine with original alpha
    const result = await sharp(adjustedRgb)
      .joinChannel(alpha)
      .png()
      .toBuffer();

    return result;
  } catch (error) {
    console.error("[ColorMatch] Alpha-safe luminosity match failed:", error.message);
    return layerBuffer;
  }
}

/**
 * Alpha-safe saturation matching
 *
 * @param {Buffer} layerBuffer - Layer with alpha channel
 * @param {Object} targetSat - Target saturation
 * @param {number} intensity - Matching intensity
 * @returns {Promise<Buffer>} Saturation-matched layer with preserved alpha
 */
export async function matchSaturationAlphaSafe(layerBuffer, targetSat, intensity = 0.3) {
  try {
    const metadata = await sharp(layerBuffer).metadata();

    // If no alpha channel, use standard method
    if (!metadata.hasAlpha) {
      return matchSaturation(layerBuffer, targetSat, intensity);
    }

    // Extract RGB and Alpha separately
    const rgb = await sharp(layerBuffer).removeAlpha().toBuffer();
    const alpha = await sharp(layerBuffer).extractChannel(3).toBuffer();

    // Apply saturation only to RGB
    const adjustedRgb = await matchSaturation(rgb, targetSat, intensity);

    // Recombine with original alpha
    const result = await sharp(adjustedRgb)
      .joinChannel(alpha)
      .png()
      .toBuffer();

    return result;
  } catch (error) {
    console.error("[ColorMatch] Alpha-safe saturation match failed:", error.message);
    return layerBuffer;
  }
}

/**
 * Full layer matching with alpha preservation
 *
 * Use this for product images and other layers with alpha channels
 * to prevent grey halos from color operations on transparent areas.
 *
 * @param {Buffer} layerBuffer - Layer with alpha channel
 * @param {Object} backgroundAnalysis - Analysis of background
 * @param {Object} options - Matching options
 * @returns {Promise<Buffer>} Fully matched layer with preserved alpha
 */
export async function matchLayerFullAlphaSafe(layerBuffer, backgroundAnalysis, options = {}) {
  const {
    tempIntensity = 0.4,
    luminosityIntensity = 0.3,
    saturationIntensity = 0.25,
    matchTemp = true,
    matchLum = true,
    matchSat = true,
  } = options;

  let result = layerBuffer;

  // Match color temperature first (alpha-safe)
  if (matchTemp && backgroundAnalysis.colorTemp) {
    result = await matchColorTempAlphaSafe(result, backgroundAnalysis.colorTemp, tempIntensity);
  }

  // Then match luminosity (alpha-safe)
  if (matchLum && backgroundAnalysis.luminosity) {
    result = await matchLuminosityAlphaSafe(result, backgroundAnalysis.luminosity, luminosityIntensity);
  }

  // Finally match saturation (alpha-safe)
  if (matchSat && backgroundAnalysis.saturation) {
    result = await matchSaturationAlphaSafe(result, backgroundAnalysis.saturation, saturationIntensity);
  }

  console.log("[ColorMatch] Applied alpha-safe full layer matching");
  return result;
}

/**
 * Adjust a hex color toward a color temperature
 * Used to make typography integrate with background color mood
 *
 * @param {string} hexColor - Hex color to adjust
 * @param {Object} colorTemp - Color temperature analysis
 * @param {number} intensity - How much to shift (0-1)
 * @returns {string} Adjusted hex color
 */
export function adjustColorForTemperature(hexColor, colorTemp, intensity = 0.15) {
  if (!hexColor || !colorTemp?.temperature || colorTemp.temperature === "neutral") {
    return hexColor;
  }

  // Parse hex color
  const hex = hexColor.replace("#", "");
  let r = parseInt(hex.substring(0, 2), 16);
  let g = parseInt(hex.substring(2, 4), 16);
  let b = parseInt(hex.substring(4, 6), 16);

  // Temperature adjustment factors
  const tempShifts = {
    warm: { r: 1.08, g: 1.02, b: 0.92 },
    slightly_warm: { r: 1.04, g: 1.01, b: 0.96 },
    slightly_cool: { r: 0.96, g: 1.01, b: 1.04 },
    cool: { r: 0.92, g: 1.02, b: 1.08 },
  };

  const shift = tempShifts[colorTemp.temperature];
  if (!shift) return hexColor;

  // Apply shift with intensity
  const apply = (value, factor) => {
    const adjusted = value * (1 + (factor - 1) * intensity);
    return Math.round(Math.max(0, Math.min(255, adjusted)));
  };

  r = apply(r, shift.r);
  g = apply(g, shift.g);
  b = apply(b, shift.b);

  // Convert back to hex
  const toHex = (n) => n.toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Recommend color temperature based on brand and direction
 *
 * @param {Object} creativeDirection - Creative direction context
 * @param {Object} brandKit - Brand kit
 * @returns {Object} Temperature recommendation
 */
export function recommendColorTemp(creativeDirection, brandKit) {
  const mood = creativeDirection?.photography_mood || "";
  const energy = creativeDirection?.energy_level || "moderate";

  // Check if mood suggests a temperature
  if (mood.includes("warm") || mood.includes("golden") || mood.includes("sunset")) {
    return { temperature: "warm", intensity: 0.4 };
  }
  if (mood.includes("cool") || mood.includes("blue") || mood.includes("night")) {
    return { temperature: "cool", intensity: 0.4 };
  }

  // Check brand colors for dominant warmth
  const colors = brandKit?.colors || [];
  const primaryColor = colors.find((c) => c.role === "primary")?.hex;

  if (primaryColor) {
    const warmColors = ["#ff", "#e0", "#d0", "#c0", "#b0", "#a0"];
    const coolColors = ["#00", "#10", "#20", "#30", "#40"];

    const colorLower = primaryColor.toLowerCase();
    if (warmColors.some((w) => colorLower.startsWith(w))) {
      return { temperature: "warm", intensity: 0.3 };
    }
    if (coolColors.some((c) => colorLower.includes(c))) {
      return { temperature: "cool", intensity: 0.3 };
    }
  }

  // Default based on energy
  const energyTemps = {
    calm: { temperature: "cool", intensity: 0.2 },
    moderate: { temperature: "neutral", intensity: 0 },
    energetic: { temperature: "warm", intensity: 0.25 },
    bold: { temperature: "warm", intensity: 0.3 },
  };

  return energyTemps[energy] || { temperature: "neutral", intensity: 0 };
}

/**
 * Get color strategy based on energy level
 * Maps energy to saturation targets, contrast levels, and temperature intensity
 *
 * @param {string} energyLevel - Energy level (calm, moderate, energetic, bold)
 * @returns {Object} Color strategy with saturation, contrast, and temperature targets
 */
export function getColorStrategyForEnergy(energyLevel) {
  const strategies = {
    calm: {
      saturation: 0.5, // Muted colors
      contrast: 0.85, // Soft contrast
      tempIntensity: 0.2, // Subtle temperature shifts
      luminosityIntensity: 0.2,
      saturationIntensity: 0.3,
      description: "Muted, understated, calm visual presence",
    },
    moderate: {
      saturation: 0.8, // Normal saturation
      contrast: 1.0, // Standard contrast
      tempIntensity: 0.4, // Normal temperature matching
      luminosityIntensity: 0.3,
      saturationIntensity: 0.25,
      description: "Balanced visual energy, professional appearance",
    },
    energetic: {
      saturation: 1.2, // Vibrant colors
      contrast: 1.2, // Higher contrast
      tempIntensity: 0.6, // Strong temperature matching
      luminosityIntensity: 0.35,
      saturationIntensity: 0.2, // Less saturation matching to preserve vibrancy
      description: "Vibrant, attention-grabbing, dynamic",
    },
    bold: {
      saturation: 1.4, // Very vibrant
      contrast: 1.3, // Maximum contrast
      tempIntensity: 0.8, // Strong temperature effects
      luminosityIntensity: 0.4,
      saturationIntensity: 0.15, // Minimal saturation matching
      description: "Bold, punchy, maximum visual impact",
    },
  };

  const strategy = strategies[energyLevel] || strategies.moderate;

  console.log(`[ColorMatch] Energy strategy for '${energyLevel}': ${strategy.description}`);

  return strategy;
}

/**
 * Apply energy-based color matching to a layer
 * Combines temperature, luminosity, and saturation matching with energy-tuned intensities
 *
 * @param {Buffer} layerBuffer - Layer to match
 * @param {Object} backgroundAnalysis - Full background analysis
 * @param {string} energyLevel - Energy level
 * @returns {Promise<Buffer>} Energy-matched layer
 */
export async function matchLayerWithEnergy(layerBuffer, backgroundAnalysis, energyLevel) {
  const strategy = getColorStrategyForEnergy(energyLevel);

  return matchLayerFull(layerBuffer, backgroundAnalysis, {
    tempIntensity: strategy.tempIntensity,
    luminosityIntensity: strategy.luminosityIntensity,
    saturationIntensity: strategy.saturationIntensity,
    matchTemp: true,
    matchLum: true,
    matchSat: true,
  });
}
