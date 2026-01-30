/**
 * Color Grading System
 *
 * Applies unified color treatment across all layers.
 * This is what makes elements look like they were "shot together".
 */

import sharp from "sharp";

/**
 * Color grade presets (like LUTs but simpler)
 *
 * These presets are calibrated to be NOTICEABLE but not overdone.
 * Previous values (2-5% adjustments) were imperceptible.
 * These values (8-15% adjustments) create visible professional grading.
 */
export const GRADE_PRESETS = {
  neutral: {
    brightness: 1.0,
    saturation: 1.0,
    contrast: 1.0,
    shadows: { lift: 0, hue: 0 },
    highlights: { compress: 0, hue: 0 },
  },
  premium: {
    brightness: 1.05,
    saturation: 0.88,
    contrast: 1.12,
    shadows: { lift: 10, hue: 0 },
    highlights: { compress: 8, hue: -8 },
    description: "Lifted shadows, increased contrast, slightly desaturated for premium feel",
  },
  vibrant: {
    brightness: 1.02,
    saturation: 1.22,
    contrast: 1.15,
    shadows: { lift: 3, hue: 5 },
    highlights: { compress: 0, hue: 8 },
    description: "Punchy saturation and contrast, warm undertones",
  },
  muted: {
    brightness: 1.02,
    saturation: 0.75,
    contrast: 0.92,
    shadows: { lift: 15, hue: -8 },
    highlights: { compress: 10, hue: 0 },
    description: "Heavily desaturated, very lifted shadows, dreamy soft look",
  },
  warm_glow: {
    brightness: 1.06,
    saturation: 1.12,
    contrast: 1.08,
    shadows: { lift: 8, hue: 15 },
    highlights: { compress: 0, hue: 20 },
    description: "Golden warmth throughout, sunset-like glow",
  },
  cool_modern: {
    brightness: 1.02,
    saturation: 0.90,
    contrast: 1.12,
    shadows: { lift: 5, hue: -15 },
    highlights: { compress: 5, hue: -12 },
    description: "Distinct cool blue tint, high contrast tech feel",
  },
  film_stock: {
    brightness: 0.96,
    saturation: 0.85,
    contrast: 1.15,
    shadows: { lift: 18, hue: 8 },
    highlights: { compress: 12, hue: -5 },
    description: "Authentic film look, significantly lifted blacks, subtle color cast",
  },
};

/**
 * Apply color grade to image
 *
 * @param {Buffer} imageBuffer - Image to grade
 * @param {string|Object} grade - Preset name or custom grade object
 * @param {number} intensity - How strongly to apply (0-1)
 * @returns {Promise<Buffer>} Graded image
 */
export async function applyColorGrade(imageBuffer, grade = "neutral", intensity = 0.7) {
  const gradeConfig = typeof grade === "string" ? GRADE_PRESETS[grade] : grade;

  if (!gradeConfig || grade === "neutral") {
    return imageBuffer;
  }

  try {
    // Interpolate settings based on intensity
    const brightness = 1 + (gradeConfig.brightness - 1) * intensity;
    const saturation = 1 + (gradeConfig.saturation - 1) * intensity;
    const contrast = 1 + ((gradeConfig.contrast || 1) - 1) * intensity;

    let pipeline = sharp(imageBuffer);

    // Apply modulation (brightness, saturation)
    pipeline = pipeline.modulate({
      brightness,
      saturation,
    });

    // Apply contrast via linear transform
    // For contrast: y = (x - 0.5) * contrast + 0.5
    // In Sharp, we use linear with a and b
    if (contrast !== 1.0) {
      // Contrast formula: multiplier = contrast, offset shifts to keep midtones
      const offset = Math.round(128 * (1 - contrast));
      pipeline = pipeline.linear(contrast, offset);
    }

    // Shadow lift (raises dark values)
    const shadowLift = (gradeConfig.shadows?.lift || 0) * intensity;
    if (shadowLift > 0) {
      // Apply gamma adjustment for shadow lift
      pipeline = pipeline.gamma(1.0 + shadowLift * 0.01);
    }

    // Get current buffer for hue shift processing
    let buffer = await pipeline.png().toBuffer();

    // Apply hue shifts (split toning) if defined
    const shadowHue = (gradeConfig.shadows?.hue || 0) * intensity;
    const highlightHue = (gradeConfig.highlights?.hue || 0) * intensity;

    if (shadowHue !== 0 || highlightHue !== 0) {
      buffer = await applyHueShift(buffer, {
        shadowHue: shadowHue,
        highlightHue: highlightHue,
        threshold: 128, // Midpoint between shadows and highlights
      });
      console.log(`[ColorGrade] Applied hue shifts: shadows=${shadowHue.toFixed(0)}°, highlights=${highlightHue.toFixed(0)}°`);
    }

    const result = buffer;

    console.log(`[ColorGrade] Applied "${typeof grade === "string" ? grade : "custom"}" at ${intensity * 100}%`);

    return result;
  } catch (error) {
    console.error("[ColorGrade] Failed:", error.message);
    return imageBuffer;
  }
}

/**
 * Apply hue shift to shadows and highlights (split toning)
 * This creates the cinematic color grading look where shadows have one tint
 * and highlights have another.
 *
 * @param {Buffer} imageBuffer - Image to process
 * @param {Object} options - Hue shift options
 * @param {number} options.shadowHue - Hue shift for shadows in degrees (-180 to 180)
 * @param {number} options.highlightHue - Hue shift for highlights in degrees (-180 to 180)
 * @param {number} options.threshold - Luminosity threshold between shadows/highlights (0-255)
 * @returns {Promise<Buffer>} Image with hue shifts applied
 */
async function applyHueShift(imageBuffer, options = {}) {
  const {
    shadowHue = 0,
    highlightHue = 0,
    threshold = 128,
  } = options;

  if (shadowHue === 0 && highlightHue === 0) {
    return imageBuffer;
  }

  try {
    const { data, info } = await sharp(imageBuffer)
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { width, height, channels } = info;
    const pixels = Buffer.from(data);

    // Process each pixel
    for (let i = 0; i < pixels.length; i += channels) {
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];

      // Calculate luminosity to determine if pixel is shadow or highlight
      const luminosity = 0.299 * r + 0.587 * g + 0.114 * b;

      // Determine hue shift amount based on luminosity
      // Shadows (below threshold) get shadowHue, highlights get highlightHue
      // With smooth transition around threshold
      const transitionWidth = 50; // Smooth transition range
      let shadowWeight, highlightWeight;

      if (luminosity < threshold - transitionWidth / 2) {
        shadowWeight = 1;
        highlightWeight = 0;
      } else if (luminosity > threshold + transitionWidth / 2) {
        shadowWeight = 0;
        highlightWeight = 1;
      } else {
        // Smooth interpolation in transition zone
        const t = (luminosity - (threshold - transitionWidth / 2)) / transitionWidth;
        shadowWeight = 1 - t;
        highlightWeight = t;
      }

      const hueShift = shadowHue * shadowWeight + highlightHue * highlightWeight;

      if (Math.abs(hueShift) < 0.5) continue; // Skip negligible shifts

      // Convert RGB to HSL, shift hue, convert back
      const [h, s, l] = rgbToHsl(r, g, b);
      const newH = (h + hueShift / 360 + 1) % 1; // Normalize to 0-1
      const [newR, newG, newB] = hslToRgb(newH, s, l);

      pixels[i] = Math.round(newR);
      pixels[i + 1] = Math.round(newG);
      pixels[i + 2] = Math.round(newB);
    }

    // Reconstruct image
    return sharp(pixels, {
      raw: { width, height, channels },
    })
      .png()
      .toBuffer();
  } catch (error) {
    console.error("[ColorGrade] Hue shift failed:", error.message);
    return imageBuffer;
  }
}

/**
 * Convert RGB to HSL
 * @param {number} r - Red (0-255)
 * @param {number} g - Green (0-255)
 * @param {number} b - Blue (0-255)
 * @returns {Array} [h, s, l] where h, s, l are 0-1
 */
function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h, s;
  const l = (max + min) / 2;

  if (max === min) {
    h = s = 0;
  } else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      case b:
        h = ((r - g) / d + 4) / 6;
        break;
    }
  }

  return [h, s, l];
}

/**
 * Convert HSL to RGB
 * @param {number} h - Hue (0-1)
 * @param {number} s - Saturation (0-1)
 * @param {number} l - Lightness (0-1)
 * @returns {Array} [r, g, b] where values are 0-255
 */
function hslToRgb(h, s, l) {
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

  return [r * 255, g * 255, b * 255];
}

/**
 * Apply contrast and levels adjustment
 *
 * @param {Buffer} imageBuffer - Image to adjust
 * @param {Object} options - Adjustment options
 * @returns {Promise<Buffer>} Adjusted image
 */
export async function applyLevels(imageBuffer, options = {}) {
  const {
    blackPoint = 0, // 0-255, values below become black
    whitePoint = 255, // 0-255, values above become white
    gamma = 1.0, // Midtone adjustment
  } = options;

  try {
    const result = await sharp(imageBuffer)
      .normalize() // Auto levels
      .gamma(gamma)
      .png()
      .toBuffer();

    return result;
  } catch (error) {
    console.error("[ColorGrade] Levels failed:", error.message);
    return imageBuffer;
  }
}

/**
 * Apply vignette effect using direct pixel manipulation
 *
 * This approach darkens pixels based on distance from center,
 * avoiding the multiply-on-black bug that corrupts images.
 *
 * @param {Buffer} imageBuffer - Image to vignette
 * @param {Object} options - Vignette options
 * @returns {Promise<Buffer>} Image with vignette
 */
export async function applyVignette(imageBuffer, options = {}) {
  const {
    intensity = 0.3, // 0-1, how dark the edges get
    radius = 0.7, // 0-1, how far vignette extends (0 = center, 1 = edges)
    softness = 0.5, // 0-1, transition softness
  } = options;

  try {
    // Get raw pixel data
    const { data, info } = await sharp(imageBuffer)
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { width, height, channels } = info;
    const pixels = Buffer.from(data);
    const centerX = width / 2;
    const centerY = height / 2;
    const maxRadius = Math.sqrt(centerX * centerX + centerY * centerY);
    const innerRadius = maxRadius * radius;

    // Process each pixel - darken based on distance from center
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = x - centerX;
        const dy = y - centerY;
        const distance = Math.sqrt(dx * dx + dy * dy);

        // Calculate darkening factor (1.0 = no change, 0.0 = black)
        let darken = 1.0;
        if (distance > innerRadius) {
          const fadeRange = maxRadius - innerRadius;
          const fadeProgress = (distance - innerRadius) / fadeRange;
          const adjustedProgress = Math.pow(fadeProgress, 1 / (softness + 0.5));
          darken = 1 - adjustedProgress * intensity;
        }

        // Apply darkening to RGB channels only
        const idx = (y * width + x) * channels;
        pixels[idx] = Math.round(pixels[idx] * darken);         // R
        pixels[idx + 1] = Math.round(pixels[idx + 1] * darken); // G
        pixels[idx + 2] = Math.round(pixels[idx + 2] * darken); // B
        // Alpha (idx + 3) unchanged if present
      }
    }

    // Reconstruct image from modified pixels
    const result = await sharp(pixels, {
      raw: { width, height, channels },
    })
      .png()
      .toBuffer();

    console.log(`[ColorGrade] Applied vignette at ${intensity * 100}%`);
    return result;
  } catch (error) {
    console.error("[ColorGrade] Vignette failed:", error.message);
    return imageBuffer; // Return original on failure
  }
}

/**
 * Recommend color grade based on brand and creative direction
 *
 * @param {Object} creativeDirection - Creative direction
 * @param {Object} brandKit - Brand kit
 * @returns {Object} Grade recommendation
 */
export function recommendColorGrade(creativeDirection, brandKit) {
  const energy = creativeDirection?.energy_level || "moderate";
  const mood = creativeDirection?.photography_mood || "";
  const isPremium = brandKit?.visual_profile?.density === "minimal";

  // Check for specific mood keywords
  if (mood.includes("vintage") || mood.includes("film")) {
    return { preset: "film_stock", intensity: 0.6 };
  }
  if (mood.includes("muted") || mood.includes("soft")) {
    return { preset: "muted", intensity: 0.5 };
  }
  if (mood.includes("vibrant") || mood.includes("bright")) {
    return { preset: "vibrant", intensity: 0.5 };
  }
  if (mood.includes("warm") || mood.includes("golden")) {
    return { preset: "warm_glow", intensity: 0.5 };
  }
  if (mood.includes("cool") || mood.includes("tech") || mood.includes("modern")) {
    return { preset: "cool_modern", intensity: 0.5 };
  }

  // Default based on energy/premium status
  if (isPremium) {
    return { preset: "premium", intensity: 0.6 };
  }

  const energyGrades = {
    calm: { preset: "muted", intensity: 0.4 },
    moderate: { preset: "premium", intensity: 0.5 },
    energetic: { preset: "vibrant", intensity: 0.5 },
    bold: { preset: "vibrant", intensity: 0.6 },
    playful: { preset: "warm_glow", intensity: 0.4 },
  };

  return energyGrades[energy] || { preset: "premium", intensity: 0.5 };
}
