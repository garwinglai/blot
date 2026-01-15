/**
 * Film Grain Overlay
 *
 * Subtle grain unifies disparate elements by adding consistent texture.
 * This creates the "photographed together" illusion.
 */

import sharp from "sharp";

/**
 * Grain style configurations
 */
export const GRAIN_STYLES = {
  fine: {
    description: "Subtle grain for premium/luxury brands",
    intensity: 0.08,
    size: 1.0,
    pattern: "fine",
    colorVariance: false,
  },
  medium: {
    description: "Balanced grain for most brands",
    intensity: 0.12,
    size: 1.5,
    pattern: "medium",
    colorVariance: false,
  },
  coarse: {
    description: "Visible grain for vintage/gritty aesthetic",
    intensity: 0.18,
    size: 2.0,
    pattern: "coarse",
    colorVariance: true,
  },
  cinematic: {
    description: "Film-like grain for high-end visuals",
    intensity: 0.10,
    size: 1.2,
    pattern: "fine",
    colorVariance: true,
  },
  warm_film: {
    description: "Warm-tinted grain for golden hour look",
    intensity: 0.10,
    size: 1.0,
    pattern: "fine",
    colorVariance: true,
    warmth: 0.3,
  },
  cool_film: {
    description: "Cool-tinted grain for modern tech look",
    intensity: 0.10,
    size: 1.0,
    pattern: "fine",
    colorVariance: true,
    warmth: -0.3,
  },
};

/**
 * Grain texture cache to avoid regenerating same texture
 */
const GRAIN_CACHE = new Map();
const CACHE_MAX_SIZE = 10;

/**
 * Generate film grain texture with color variance support
 *
 * Creates either gray or colored grain based on style configuration.
 * Colored grain uses independent noise per channel for a more organic look.
 * Includes caching to avoid regenerating identical textures.
 *
 * @param {number} width - Canvas width
 * @param {number} height - Canvas height
 * @param {Object} options - Grain options
 * @param {string} options.style - Grain style preset
 * @param {number} options.intensity - Override intensity
 * @param {number} options.seed - Random seed for reproducibility
 * @param {boolean} options.colorVariance - Enable per-channel noise
 * @param {number} options.warmth - Warmth tint (-1 cool to +1 warm)
 * @returns {Promise<Buffer>} Grain texture buffer
 */
export async function generateGrainTexture(width, height, options = {}) {
  const {
    style = "fine",
    seed = Date.now(),
  } = options;

  const config = GRAIN_STYLES[style] || GRAIN_STYLES.fine;
  const effectiveIntensity = options.intensity || config.intensity;
  const colorVariance = options.colorVariance ?? config.colorVariance ?? false;
  const warmth = options.warmth ?? config.warmth ?? 0;
  const grainScale = config.size || 1.0;

  // Check cache first
  const cacheKey = `${width}x${height}-${style}-${effectiveIntensity}-${colorVariance}-${warmth}`;
  if (GRAIN_CACHE.has(cacheKey)) {
    console.log("[Grain] Using cached texture");
    return GRAIN_CACHE.get(cacheKey);
  }

  try {
    // Scale grain size based on canvas resolution
    const baseResolution = 1080;
    const scaleFactor = Math.max(1, Math.round((width / baseResolution) * grainScale));

    // Generate at scaled size then resize for appropriate grain size
    const scaledWidth = Math.ceil(width / scaleFactor);
    const scaledHeight = Math.ceil(height / scaleFactor);

    // Create noise pattern using raw buffer
    const channels = 4;
    const dataSize = scaledWidth * scaledHeight * channels;
    const noiseData = Buffer.alloc(dataSize);

    // Generate procedural noise
    for (let i = 0; i < dataSize; i += channels) {
      const pixelIndex = i / channels;

      if (colorVariance) {
        // Independent noise for each channel (more organic/film-like)
        const noiseR = pseudoRandom(seed + pixelIndex);
        const noiseG = pseudoRandom(seed + pixelIndex + 1000000);
        const noiseB = pseudoRandom(seed + pixelIndex + 2000000);

        // Apply warmth tint: positive = more red, negative = more blue
        const warmthR = warmth > 0 ? warmth * 0.15 : 0;
        const warmthB = warmth < 0 ? Math.abs(warmth) * 0.15 : 0;

        noiseData[i] = clampByte(128 + Math.round((noiseR - 0.5 + warmthR) * 255 * effectiveIntensity)); // R
        noiseData[i + 1] = clampByte(128 + Math.round((noiseG - 0.5) * 255 * effectiveIntensity)); // G
        noiseData[i + 2] = clampByte(128 + Math.round((noiseB - 0.5 - warmthB) * 255 * effectiveIntensity)); // B
      } else {
        // Same noise for all channels (gray grain)
        const noise = pseudoRandom(seed + pixelIndex);
        const grainValue = clampByte(128 + Math.round((noise - 0.5) * 255 * effectiveIntensity));

        noiseData[i] = grainValue; // R
        noiseData[i + 1] = grainValue; // G
        noiseData[i + 2] = grainValue; // B
      }

      noiseData[i + 3] = 255; // A (fully opaque)
    }

    // Create image from noise data
    let grainBuffer = await sharp(noiseData, {
      raw: {
        width: scaledWidth,
        height: scaledHeight,
        channels,
      },
    })
      .png()
      .toBuffer();

    // Resize to target size if we scaled down for grain size
    if (scaleFactor > 1) {
      grainBuffer = await sharp(grainBuffer)
        .resize(width, height, { kernel: "nearest" }) // Nearest for crisp grain
        .png()
        .toBuffer();
    }

    // Cache the result (with size limit)
    if (GRAIN_CACHE.size >= CACHE_MAX_SIZE) {
      const firstKey = GRAIN_CACHE.keys().next().value;
      GRAIN_CACHE.delete(firstKey);
    }
    GRAIN_CACHE.set(cacheKey, grainBuffer);

    console.log(`[Grain] Generated ${colorVariance ? "colored" : "gray"} ${style} grain (${warmth > 0 ? "warm" : warmth < 0 ? "cool" : "neutral"})`);

    return grainBuffer;
  } catch (error) {
    console.error("[Grain] Failed to generate grain texture:", error.message);
    return null;
  }
}

/**
 * Clamp value to valid byte range (0-255)
 */
function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

/**
 * Apply grain overlay to image
 *
 * @param {Buffer} imageBuffer - Source image
 * @param {Object} options - Grain options
 * @returns {Promise<Buffer>} Image with grain
 */
export async function applyGrainOverlay(imageBuffer, options = {}) {
  const {
    style = "fine",
    opacity = 0.1,
    blendMode = "overlay",
  } = options;

  try {
    // Get image dimensions
    const metadata = await sharp(imageBuffer).metadata();
    const { width, height } = metadata;

    // Generate grain texture
    const grainBuffer = await generateGrainTexture(width, height, { style });

    if (!grainBuffer) {
      return imageBuffer;
    }

    // Create grain with reduced opacity
    const grainWithOpacity = await sharp(grainBuffer)
      .ensureAlpha()
      .modulate({
        saturation: 0, // Ensure grayscale
      })
      .png()
      .toBuffer();

    // Composite grain over image
    // Sharp's blend modes: over, multiply, screen, overlay, etc.
    const blendModeMap = {
      overlay: "overlay",
      multiply: "multiply",
      screen: "screen",
      softlight: "soft-light",
    };

    const result = await sharp(imageBuffer)
      .composite([
        {
          input: grainWithOpacity,
          blend: blendModeMap[blendMode] || "overlay",
          opacity: opacity,
        },
      ])
      .png()
      .toBuffer();

    console.log(`[Grain] Applied ${style} grain at ${opacity * 100}% opacity`);

    return result;
  } catch (error) {
    console.error("[Grain] Failed to apply grain:", error.message);
    return imageBuffer;
  }
}

/**
 * Recommend grain style based on brand energy
 *
 * @param {string} brandEnergy - Brand energy level
 * @param {boolean} isPremium - Whether brand is premium
 * @returns {Object} Grain recommendation
 */
export function recommendGrainStyle(brandEnergy, isPremium = false) {
  if (isPremium) {
    return {
      style: "cinematic",
      opacity: 0.08,
      description: "Subtle cinematic grain for premium feel",
    };
  }

  const recommendations = {
    calm: { style: "fine", opacity: 0.06 },
    moderate: { style: "fine", opacity: 0.08 },
    energetic: { style: "medium", opacity: 0.10 },
    bold: { style: "medium", opacity: 0.12 },
    playful: { style: "fine", opacity: 0.07 },
  };

  return recommendations[brandEnergy] || recommendations.moderate;
}

/**
 * Simple pseudo-random number generator
 * Provides consistent results for same seed
 */
function pseudoRandom(seed) {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}
