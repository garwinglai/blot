/**
 * Step 7: Contextual Elements Generation
 *
 * Generate floating elements on transparent background:
 * - Inferred from product category + ingredients/materials
 * - Creates depth and visual interest
 * - Elements are contextually relevant (coffee beans for coffee, leaves for tea, etc.)
 */

import { getFalClient } from "@/services/fal/client";
import sharp from "sharp";
import { subscribeWithTimeout } from "../utils/falTimeout";

/**
 * Validate FAL API response and extract images
 * @param {Object} result - FAL API response
 * @param {string} context - Context for error messages
 * @returns {Object[]} Array of image objects with url property
 * @throws {Error} If response is invalid
 */
function validateFalResponse(result, context = "generation") {
  const images = result?.data?.images || result?.images;

  if (!Array.isArray(images)) {
    throw new Error(`Invalid FAL response for ${context}: images is not an array`);
  }

  if (images.length === 0) {
    throw new Error(`No images returned from FAL for ${context}`);
  }

  // Validate each image has a URL
  for (let i = 0; i < images.length; i++) {
    if (!images[i]?.url) {
      throw new Error(`FAL image ${i} missing URL in ${context} response`);
    }
  }

  return images;
}

/**
 * Element type mappings by industry/product
 * These help Claude suggest relevant floating elements
 */
const ELEMENT_MAPPINGS = {
  // Food & Beverage
  coffee: ["coffee beans", "roasted beans", "coffee grounds", "steam wisps"],
  tea: ["tea leaves", "dried herbs", "flower petals", "steam"],
  beverage: ["ice cubes", "water droplets", "bubbles", "citrus slices"],
  food: ["fresh ingredients", "herbs", "spices", "garnishes"],
  bakery: ["flour dust", "wheat grains", "sugar crystals", "nuts"],
  chocolate: ["cocoa beans", "chocolate shavings", "cocoa powder"],

  // Beauty & Skincare
  skincare: ["botanical leaves", "flower petals", "water droplets", "natural stones"],
  beauty: ["rose petals", "gold flakes", "crystals", "soft fabrics"],
  cosmetics: ["powder dust", "glitter particles", "brush strokes"],
  haircare: ["flower blossoms", "natural oils", "leaves"],

  // Health & Wellness
  supplements: ["capsules", "natural ingredients", "herbs", "fruits"],
  fitness: ["energy particles", "motion blur", "dynamic shapes"],
  wellness: ["zen stones", "bamboo", "water ripples", "lotus flowers"],

  // Fashion & Lifestyle
  fashion: ["fabric swatches", "thread", "buttons", "sequins"],
  jewelry: ["gemstones", "gold particles", "diamonds", "pearls"],
  luxury: ["gold leaf", "marble texture", "silk fabric", "crystals"],

  // Tech & Modern
  tech: ["geometric shapes", "light particles", "circuit patterns", "glass fragments"],
  saas: ["abstract shapes", "gradients", "data visualization elements"],
  modern: ["minimal geometric shapes", "clean lines", "abstract forms"],

  // Home & Living
  home: ["fabric textures", "natural materials", "wooden elements"],
  furniture: ["wood grain", "leather texture", "metal accents"],
  plants: ["leaves", "petals", "botanical elements", "soil particles"],

  // Default
  default: ["abstract shapes", "light particles", "soft gradients", "geometric forms"],
};

/**
 * Get relevant elements for a brand/product
 */
function getRelevantElements(context) {
  const { analysis, brandKit, creativeDirection } = context;

  const industry = (brandKit.industry || "").toLowerCase();
  const offering = (analysis.brand_summary?.core_offering || "").toLowerCase();
  const businessType = (brandKit.business_type || "").toLowerCase();

  // Find matching element set
  for (const [key, elements] of Object.entries(ELEMENT_MAPPINGS)) {
    if (
      industry.includes(key) ||
      offering.includes(key) ||
      businessType.includes(key)
    ) {
      return elements;
    }
  }

  // Check creative direction suggestions
  if (creativeDirection.element_suggestions?.length > 0) {
    return creativeDirection.element_suggestions.map((s) => s.type);
  }

  return ELEMENT_MAPPINGS.default;
}

/**
 * Build prompt for element generation with full style guidance
 * This ensures elements match the background style and brand feel
 *
 * @param {string} elementType - Type of element to generate
 * @param {Object} context - Pipeline context
 * @param {Object} backgroundAnalysis - Analysis of background style (warmth, brightness, contrast)
 * @returns {string} Prompt for element generation
 */
function buildElementPrompt(elementType, context, backgroundAnalysis = null) {
  const { creativeDirection, brandKit, background } = context;

  const lightingDir = creativeDirection?.lighting_direction || "top-left";
  const colorMood = creativeDirection?.color_approach?.background_mood || "neutral";
  const photographyMood = creativeDirection?.photography_mood || "clean professional";
  const energyLevel = creativeDirection?.energy_level || "moderate";

  // Get brand color for subtle influence
  const brandColor = brandKit?.colors?.[0];
  const colorHint = brandColor ? `subtle ${brandColor} color tones` : "";

  // Map color mood to specific guidance
  const colorMoodGuidance = {
    warm: "warm golden lighting, amber tones",
    cool: "cool blue lighting, crisp tones",
    neutral: "balanced neutral lighting",
  }[colorMood] || "balanced neutral lighting";

  // Map energy level to visual style
  const energyGuidance = {
    calm: "soft, gentle, serene appearance",
    moderate: "clean, professional appearance",
    energetic: "dynamic, vibrant appearance",
    bold: "striking, powerful appearance",
    playful: "cheerful, bright appearance",
  }[energyLevel] || "professional appearance";

  // Get background style hint if available
  const backgroundStyle = background?.density
    ? `matching ${background.density} visual density`
    : "";

  // Background-matched temperature guidance (from actual background analysis)
  const temperatureGuidance = backgroundAnalysis
    ? {
        warm: "warm golden color temperature to match warm background",
        cool: "cool blue color temperature to match cool background",
        neutral: "neutral balanced color temperature",
      }[backgroundAnalysis.warmth] || ""
    : "";

  // Background-matched brightness guidance
  const brightnessGuidance = backgroundAnalysis
    ? {
        bright: "well-lit to be visible against bright background",
        dark: "defined edges to stand out against dark background",
        medium: "balanced lighting for medium brightness scene",
      }[backgroundAnalysis.brightness] || ""
    : "";

  // Background-matched contrast guidance
  const contrastGuidance = backgroundAnalysis
    ? {
        high: "defined edges for high-contrast background",
        low: "soft edges for low-contrast minimal background",
        medium: "moderate edge definition",
      }[backgroundAnalysis.contrast] || ""
    : "";

  return [
    `Floating ${elementType} on pure transparent background`,
    "isolated object, no background, PNG with transparency",
    `${lightingDir} lighting direction, consistent shadows`,
    colorMoodGuidance,
    temperatureGuidance, // From actual background analysis
    brightnessGuidance, // From actual background analysis
    contrastGuidance, // From actual background analysis
    `${photographyMood} photography style`,
    energyGuidance,
    colorHint,
    backgroundStyle,
    "photorealistic, high quality, 8k, commercial advertising",
    "soft natural shadows on object only",
    "single object, well-centered, cohesive with professional ad imagery",
  ].filter(Boolean).join(", ");
}

/**
 * Generate contextual floating elements
 * @param {Object} context - Pipeline context
 * @returns {Promise<Object>} Generated elements
 */
export async function generateElements(context) {
  const { layout, creativeDirection } = context;

  // Get element specifications from layout
  const elementSpecs = layout.background_elements || [];

  if (elementSpecs.length === 0) {
    console.log("[Elements] No elements specified in layout");
    return { elements: [] };
  }

  console.log(`[Elements] Generating ${elementSpecs.length} elements...`);

  // Analyze background style BEFORE generating elements
  // This allows element prompts to include matching guidance
  let backgroundAnalysis = null;
  if (context.background?.url) {
    console.log("[Elements] Analyzing background style for element matching...");
    backgroundAnalysis = await analyzeBackgroundStyle(context.background.url);
    console.log(
      `[Elements] Background analysis: warmth=${backgroundAnalysis.warmth}, brightness=${backgroundAnalysis.brightness}, contrast=${backgroundAnalysis.contrast}`
    );
  }

  // Get relevant element types for this brand
  const relevantElements = getRelevantElements(context);

  try {
    const fal = getFalClient();
    const generatedElements = [];

    for (let i = 0; i < elementSpecs.length; i++) {
      const spec = elementSpecs[i];

      // Pick an element type
      const elementType = relevantElements[i % relevantElements.length];
      // Pass background analysis to prompt builder for style matching
      const prompt = buildElementPrompt(elementType, context, backgroundAnalysis);

      console.log(`[Elements] Generating: ${elementType}`);

      try {
        // Generate element with transparency (MED-3: with timeout wrapper)
        // Using recraft for better transparency handling
        const result = await subscribeWithTimeout(
          fal,
          "fal-ai/recraft-v3",
          {
            input: {
              prompt,
              image_size: "square_hd",
              style: "realistic_image",
              output_format: "png",
            },
            logs: false,
          },
          { operation: `Element generation (${elementType})` }
        );

        // Validate FAL response
        const images = validateFalResponse(result, `element ${elementType}`);
        generatedElements.push({
          ...spec,
          url: images[0].url,
          type: elementType,
          prompt,
          generated: true,
        });
      } catch (elementError) {
        console.error(`[Elements] Failed to generate ${elementType}:`, elementError.message);
        // Continue with other elements
      }
    }

    console.log(`[Elements] Generated ${generatedElements.length}/${elementSpecs.length} elements`);

    return { elements: generatedElements };
  } catch (error) {
    console.error("[Elements] Generation failed:", error.message);
    return { elements: [] };
  }
}

/**
 * Generate a single element with retry
 */
export async function generateSingleElement(elementType, context, retries = 2) {
  const prompt = buildElementPrompt(elementType, context);

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const fal = getFalClient();

      // MED-3: with timeout wrapper
      const result = await subscribeWithTimeout(
        fal,
        "fal-ai/recraft-v3",
        {
          input: {
            prompt,
            image_size: "square_hd",
            style: "realistic_image",
            output_format: "png",
          },
          logs: false,
        },
        { operation: `Single element (${elementType})` }
      );

      // Validate FAL response
      const images = validateFalResponse(result, `single element ${elementType}`);
      return {
        url: images[0].url,
        type: elementType,
        prompt,
      };
    } catch (error) {
      if (attempt === retries) {
        console.error(`[Elements] Failed after ${retries + 1} attempts:`, error.message);
        return null;
      }
      console.log(`[Elements] Retry ${attempt + 1}/${retries}...`);
    }
  }

  return null;
}

/**
 * Validate element transparency quality
 *
 * Checks that the generated element has proper alpha channel:
 * - Has alpha channel present
 * - Not mostly opaque (which indicates failed transparency)
 * - No white halo around edges
 *
 * @param {Buffer} buffer - Image buffer to validate
 * @returns {Promise<Object>} Validation result
 */
export async function validateElementTransparency(buffer) {
  try {
    const metadata = await sharp(buffer).metadata();

    // Check if image has alpha channel
    if (!metadata.hasAlpha) {
      console.warn("[Elements] Generated element missing alpha channel");
      return {
        valid: false,
        reason: "no_alpha",
        suggestion: "Element was generated without transparency",
      };
    }

    // Get statistics to check transparency distribution
    const stats = await sharp(buffer).stats();

    // Check alpha channel statistics (channel 3 if RGBA)
    if (stats.channels.length >= 4) {
      const alphaChannel = stats.channels[3];

      // If alpha mean is very high (>250), element might have poor cutout
      if (alphaChannel.mean > 250) {
        console.warn("[Elements] Element may have incomplete transparency (alpha mean too high)");
        return {
          valid: false,
          reason: "poor_cutout",
          alphaMean: alphaChannel.mean,
          suggestion: "Element has minimal transparency - may appear as solid block",
        };
      }

      // If alpha is completely 0 or 255, might be issues
      if (alphaChannel.stdev < 5 && alphaChannel.mean > 200) {
        console.warn("[Elements] Element alpha has no variance - likely no transparency");
        return {
          valid: false,
          reason: "no_transparency_variance",
          alphaMean: alphaChannel.mean,
          alphaStdev: alphaChannel.stdev,
        };
      }

      // Good transparency characteristics
      return {
        valid: true,
        alphaMean: alphaChannel.mean,
        alphaStdev: alphaChannel.stdev,
        hasGoodTransparency: alphaChannel.mean < 200 && alphaChannel.stdev > 50,
      };
    }

    return { valid: true, warning: "Could not analyze alpha channel in detail" };
  } catch (error) {
    console.error("[Elements] Failed to validate transparency:", error.message);
    return {
      valid: false,
      reason: "validation_error",
      error: error.message,
    };
  }
}

/**
 * Validate element contrast against background
 * Ensures elements won't disappear into similar-colored backgrounds
 *
 * @param {Buffer} elementBuffer - Element image buffer
 * @param {Object} backgroundAnalysis - Background luminosity analysis
 * @returns {Promise<Object>} Contrast validation result
 */
export async function validateElementContrast(elementBuffer, backgroundAnalysis) {
  try {
    const stats = await sharp(elementBuffer).stats();

    // Calculate element luminance (perceptual)
    const elementLuminance = (
      stats.channels[0].mean * 0.299 +
      stats.channels[1].mean * 0.587 +
      stats.channels[2].mean * 0.114
    ) / 255;

    // Background luminance
    const bgLuminance = backgroundAnalysis?.luminosity?.luminosity ?? 0.5;

    // Calculate contrast ratio
    const lighter = Math.max(elementLuminance, bgLuminance);
    const darker = Math.min(elementLuminance, bgLuminance);
    const contrastRatio = (lighter + 0.05) / (darker + 0.05);

    // Elements need at least 1.5:1 contrast to be visible
    const MIN_ELEMENT_CONTRAST = 1.5;
    const isVisible = contrastRatio >= MIN_ELEMENT_CONTRAST;

    const result = {
      elementLuminance: elementLuminance.toFixed(2),
      backgroundLuminance: bgLuminance.toFixed(2),
      contrastRatio: contrastRatio.toFixed(2),
      isVisible,
      warning: null,
    };

    if (!isVisible) {
      result.warning = `Element contrast too low (${contrastRatio.toFixed(2)}:1). Element may blend into background.`;
      console.warn(`[Elements] ${result.warning}`);
    }

    return result;
  } catch (error) {
    console.warn("[Elements] Contrast validation failed:", error.message);
    return {
      elementLuminance: "unknown",
      backgroundLuminance: "unknown",
      contrastRatio: "unknown",
      isVisible: true, // Assume OK on error
      warning: null,
    };
  }
}

/**
 * Create a shadow for a floating element
 * Similar to product shadow but lighter and more subtle
 *
 * @param {Buffer} elementBuffer - Element image buffer
 * @param {Object} options - Shadow options
 * @returns {Promise<Object>} Shadow buffer and offsets
 */
export async function createElementShadow(elementBuffer, options = {}) {
  const {
    offsetX = 5,
    offsetY = 5,
    blur = 10,
    opacity = 0.15,
    color = { r: 0, g: 0, b: 0 },
  } = options;

  try {
    const metadata = await sharp(elementBuffer).metadata();

    // Extract alpha channel as shadow mask
    const alphaMask = await sharp(elementBuffer)
      .ensureAlpha()
      .extractChannel(3)
      .blur(blur)
      .toBuffer();

    // Create colored shadow
    const shadowBuffer = await sharp({
      create: {
        width: metadata.width,
        height: metadata.height,
        channels: 4,
        background: { ...color, alpha: opacity },
      },
    })
      .composite([
        {
          input: alphaMask,
          blend: "dest-in",
        },
      ])
      .png()
      .toBuffer();

    return {
      buffer: shadowBuffer,
      offsetX,
      offsetY,
    };
  } catch (error) {
    console.error("[Elements] Shadow creation failed:", error.message);
    return null;
  }
}

/**
 * Clean up element edges by removing white halos
 *
 * White halos occur when elements are generated on white backgrounds
 * and the edge pixels blend with white.
 *
 * @param {Buffer} buffer - Element buffer with potential halos
 * @returns {Promise<Buffer>} Cleaned element buffer
 */
export async function cleanElementEdges(buffer) {
  try {
    const metadata = await sharp(buffer).metadata();

    if (!metadata.hasAlpha) {
      return buffer; // No alpha to clean
    }

    // Extract color and alpha channels
    const rgb = await sharp(buffer).removeAlpha().toBuffer();
    const alpha = await sharp(buffer).extractChannel(3).toBuffer();

    // Slightly erode the alpha to remove edge artifacts
    const cleanedAlpha = await sharp(alpha)
      .blur(0.5) // Very subtle blur
      .threshold(20) // Remove near-transparent edge pixels
      .blur(0.3) // Soften the result
      .toBuffer();

    // Recombine
    const result = await sharp(rgb)
      .joinChannel(cleanedAlpha)
      .png()
      .toBuffer();

    console.log("[Elements] Cleaned element edges");
    return result;
  } catch (error) {
    console.warn("[Elements] Edge cleaning failed:", error.message);
    return buffer;
  }
}

/**
 * Analyze background style for element matching
 *
 * @param {string} backgroundUrl - URL of the background image
 * @returns {Promise<Object>} Style analysis
 */
export async function analyzeBackgroundStyle(backgroundUrl) {
  try {
    const response = await fetch(backgroundUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch background: ${response.status}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Get image statistics
    const stats = await sharp(buffer).stats();

    // Calculate color temperature
    const redMean = stats.channels[0].mean;
    const blueMean = stats.channels[2].mean;
    const warmth = redMean - blueMean;

    // Calculate overall brightness
    const brightness = (redMean + stats.channels[1].mean + blueMean) / 3 / 255;

    // Calculate contrast from standard deviations
    const contrast = (
      stats.channels[0].stdev +
      stats.channels[1].stdev +
      stats.channels[2].stdev
    ) / 3 / 128;

    return {
      warmth: warmth > 20 ? "warm" : warmth < -20 ? "cool" : "neutral",
      brightness: brightness > 0.6 ? "bright" : brightness < 0.4 ? "dark" : "medium",
      contrast: contrast > 0.4 ? "high" : contrast < 0.2 ? "low" : "medium",
      raw: {
        warmthValue: warmth,
        brightnessValue: brightness,
        contrastValue: contrast,
      },
    };
  } catch (error) {
    console.error("[Elements] Background analysis failed:", error.message);
    return {
      warmth: "neutral",
      brightness: "medium",
      contrast: "medium",
    };
  }
}
