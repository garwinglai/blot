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
import Anthropic from "@anthropic-ai/sdk";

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
 * Use Claude to generate contextually relevant element types based on brand
 * This replaces the hardcoded ELEMENT_MAPPINGS approach for better brand relevance
 *
 * @param {Object} context - Pipeline context with brandKit, analysis, creativeDirection
 * @param {number} count - Number of element types to generate
 * @returns {Promise<string[]>} Array of element type descriptions
 */
async function generateElementTypesWithAI(context, count = 3) {
  const { brandKit, analysis, creativeDirection } = context;

  // Get product details for better context
  const productDetails = analysis?.product_details || {};
  const materials = productDetails.materials?.join(", ") || "";
  const useCase = productDetails.use_case || "";
  const lifestyle = analysis?.brand_summary?.lifestyle_context || "";

  // Get creative direction suggestions as guidance (if available)
  const suggestedElements = creativeDirection?.element_suggestions || [];
  const suggestionsText = suggestedElements.length > 0
    ? `\nSUGGESTED ELEMENTS (use as inspiration):\n${suggestedElements.map((s) => `- ${s.type} (${s.purpose})`).join("\n")}`
    : "";

  const anthropic = new Anthropic();

  const prompt = `You are an expert at selecting photogenic floating elements for premium advertising photography.

BRAND:
- Name: ${brandKit?.business_name || "Unknown"}
- Industry: ${brandKit?.industry || "General"}
- What they sell: ${analysis?.brand_summary?.core_offering || "Products/Services"}
- Target customer: ${analysis?.brand_summary?.target_audience || "General consumers"}
- Brand vibe: ${analysis?.brand_summary?.brand_personality?.join(", ") || "Professional"}

PRODUCT DETAILS (use these for relevance):
- Materials: ${materials || "Not specified"}
- Use case: ${useCase || "General use"}
- Lifestyle context: ${lifestyle || "Not specified"}
${suggestionsText}

STYLE:
- Energy: ${creativeDirection?.energy_level || "moderate"}
- Mood: ${creativeDirection?.color_approach?.background_mood || "neutral"}

Generate exactly ${count} PHOTOGENIC floating elements that DIRECTLY RELATE to this specific product.

RULES:
1. Elements must be PHYSICAL OBJECTS that can be photographed (no text, no UI, no abstract concepts)
2. Elements must DIRECTLY relate to the product's materials, use case, or lifestyle
3. Each element must be a SINGLE, SPECIFIC object (not a category)
4. Think: What would a professional photographer place around THIS SPECIFIC product?
5. AVOID generic items that could go with any brand

CRITICAL - Elements must pass this test:
"Would someone looking at this element immediately think of ${brandKit?.business_name || "this brand"}'s products?"

BAD examples for a dog bed brand:
- "wheat sheaf" ❌ (no connection to dogs or beds)
- "rolled blanket" ❌ (too generic, not dog-specific)
- "random bowl" ❌ (not contextual)

GOOD examples for a dog bed brand:
- "soft plush dog toy" ✓ (relates to dogs, comfort)
- "wooden dog bone treat" ✓ (dog-specific)
- "cozy fleece fabric swatch" ✓ (relates to bed materials)

Return ONLY a JSON array with ${count} specific element descriptions:
["element 1", "element 2", "element 3"]`;

  try {
    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 256,
      messages: [{ role: "user", content: prompt }],
    });

    const text = response.content[0]?.text || "[]";

    // Extract JSON array from response
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      const elements = JSON.parse(jsonMatch[0]);
      if (Array.isArray(elements) && elements.length > 0) {
        console.log(`[Elements] AI generated element types: ${elements.join(", ")}`);
        return elements;
      }
    }

    throw new Error("Invalid AI response format");
  } catch (error) {
    console.warn(`[Elements] AI element generation failed, using fallback: ${error.message}`);
    // Fallback to creative direction suggestions or generic elements
    if (creativeDirection?.element_suggestions?.length > 0) {
      return creativeDirection.element_suggestions.map((s) => s.type);
    }
    return ["soft ambient light glow", "gentle color gradient orb", "subtle depth blur"];
  }
}

/**
 * Get relevant elements for a brand/product
 * Always uses AI to generate contextually perfect element types based on full brand context
 *
 * @param {Object} context - Pipeline context
 * @param {number} count - Number of elements needed
 * @returns {Promise<string[]>} Array of element type descriptions
 */
async function getRelevantElements(context, count = 3) {
  // Always use AI generation for best results
  // Creative direction suggestions are too vague for image generation
  // (e.g., "Limited-time indicator" is text, not a visual element)
  return await generateElementTypesWithAI(context, count);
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

  // Check if elements should be skipped
  const skipElements = creativeDirection?.skip_elements === true;
  const designApproach = creativeDirection?.design_approach;

  // Skip elements for minimal designs or when explicitly disabled
  if (skipElements) {
    console.log("[Elements] Skipping element generation (skip_elements: true)");
    return { elements: [] };
  }

  if (designApproach === "minimal") {
    console.log("[Elements] Skipping element generation (minimal design approach)");
    return { elements: [] };
  }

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

  // Get relevant element types for this brand using AI
  const relevantElements = await getRelevantElements(context, elementSpecs.length);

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
        // Generate element with Recraft (won't have transparency - Recraft v3 doesn't support it)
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
        const generatedUrl = images[0].url;

        // Remove background using BiRefNet for proper transparency
        // Recraft v3 doesn't support transparent backgrounds, so we remove it after
        console.log(`[Elements] Removing background from ${elementType}...`);
        let finalUrl = generatedUrl;
        try {
          const bgRemoved = await subscribeWithTimeout(
            fal,
            "fal-ai/birefnet",
            {
              input: {
                image_url: generatedUrl,
                model: "General Use (Light)",
                operating_resolution: "1024x1024",
                output_format: "png",
              },
            },
            { operation: `Background removal (${elementType})`, timeout: 30000 }
          );
          const bgRemovedData = bgRemoved.data || bgRemoved;
          if (bgRemovedData.image?.url) {
            finalUrl = bgRemovedData.image.url;
            console.log(`[Elements] Background removed for ${elementType}`);
          }
        } catch (bgError) {
          console.warn(`[Elements] Background removal failed for ${elementType}, using original:`, bgError.message);
        }

        // Validate transparency on final image
        let hasTransparency = true;
        try {
          const imageBuffer = await fetch(finalUrl).then((r) => r.arrayBuffer()).then(Buffer.from);
          const transparencyCheck = await validateElementTransparency(imageBuffer);
          hasTransparency = transparencyCheck.valid;
          if (!transparencyCheck.valid) {
            console.warn(`[Elements] Transparency validation failed for ${elementType}: ${transparencyCheck.reason}`);
          }
        } catch (valError) {
          console.warn(`[Elements] Transparency validation error for ${elementType}:`, valError.message);
        }

        generatedElements.push({
          ...spec,
          url: finalUrl,
          type: elementType,
          prompt,
          generated: true,
          hasTransparency,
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
