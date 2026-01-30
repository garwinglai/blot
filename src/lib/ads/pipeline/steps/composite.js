/**
 * Step 9: Compositing
 *
 * Sharp-based layered assembly with depth and blur.
 *
 * Layer stack (bottom to top):
 * 0. Background
 * 1. Far elements (blurred)
 * 2. Text behind product (if applicable)
 * 3. Product shadow
 * 4. Product
 * 5. Product glow (subtle)
 * 6. Near elements (sharper)
 * 7. Text in front (added in typography step)
 * 8. Logo
 * 9. Badges
 *
 * Critical Cohesion Techniques:
 * - Consistent shadow direction
 * - Depth through blur
 * - Edge cropping for depth
 * - Color temperature matching
 *
 * COMP-1: Memory Management
 * - Intermediate buffers are released after use
 * - Helper function cleans up buffer references
 */

import sharp from "sharp";
import {
  analyzeColorTemp,
  matchColorTemp,
  analyzeLuminosity,
  matchLuminosity,
  analyzeSaturation,
  matchSaturation,
  deriveAmbientShadowColor,
  analyzeLayerFull,
  matchLayerFull,
  matchLayerFullAlphaSafe,
  getLuminance,
  getContrastRatio,
  getColorStrategyForEnergy,
} from "../cohesion/colorMatch";
import { getFalClient } from "@/services/fal/client";
import { subscribeWithTimeout } from "../utils/falTimeout";

/**
 * COMP-1: Helper to hint garbage collection by releasing buffer references
 * Call this after processing large intermediate buffers
 * Note: Node.js handles GC automatically, but this helps signal intent
 *
 * @param {...any} buffers - Buffers to release
 */
function releaseBuffers(...buffers) {
  // Setting to undefined allows GC to reclaim sooner
  // This is primarily a documentation/intent signal in JavaScript
  for (let i = 0; i < buffers.length; i++) {
    buffers[i] = undefined;
  }
}

/**
 * COMP-1: Process image through pipeline, releasing intermediates
 * Chains Sharp operations efficiently to minimize memory footprint
 *
 * @param {Buffer} buffer - Input buffer
 * @param {Array<Function>} operations - Array of async Sharp operations
 * @returns {Promise<Buffer>} Final processed buffer
 */
async function processWithCleanup(buffer, operations) {
  let current = buffer;
  for (const op of operations) {
    const next = await op(current);
    // Let previous buffer be collected
    current = next;
  }
  return current;
}

/**
 * Check product-background contrast for visibility
 * Returns warning if product may be hard to see against background
 *
 * @param {Buffer} productBuffer - Product image buffer
 * @param {Object} backgroundAnalysis - Background analysis
 * @param {Object} productSpec - Product position spec
 * @returns {Promise<Object>} Contrast analysis result
 */
async function checkProductBackgroundContrast(productBuffer, backgroundAnalysis, productSpec) {
  try {
    // Analyze product luminosity
    const productStats = await sharp(productBuffer).stats();

    // Calculate product edge luminance (using mean of all channels)
    const productLuminance = (
      productStats.channels[0].mean * 0.299 +
      productStats.channels[1].mean * 0.587 +
      productStats.channels[2].mean * 0.114
    ) / 255;

    // Background luminance
    const bgLuminance = backgroundAnalysis?.luminosity?.luminosity ?? 0.5;

    // Calculate contrast ratio
    const contrastRatio = getContrastRatio(productLuminance, bgLuminance);

    // Minimum contrast for product visibility (lower than text - 2:1 is reasonable)
    const MIN_PRODUCT_CONTRAST = 1.5;

    const result = {
      productLuminance: productLuminance.toFixed(2),
      backgroundLuminance: bgLuminance.toFixed(2),
      contrastRatio: contrastRatio.toFixed(2),
      isVisible: contrastRatio >= MIN_PRODUCT_CONTRAST,
      warning: null,
    };

    if (!result.isVisible) {
      result.warning = `Product contrast too low (${contrastRatio.toFixed(2)}:1). Product may blend into background.`;
      console.warn(`[Composite] ${result.warning}`);
    } else {
      console.log(`[Composite] Product contrast OK (${contrastRatio.toFixed(2)}:1)`);
    }

    return result;
  } catch (error) {
    console.warn("[Composite] Product contrast check failed:", error.message);
    return {
      productLuminance: "unknown",
      backgroundLuminance: "unknown",
      contrastRatio: "unknown",
      isVisible: true, // Assume OK on error
      warning: null,
    };
  }
}

/**
 * Shadow configuration based on lighting direction
 */
const SHADOW_CONFIGS = {
  "top-left": { offsetX: 15, offsetY: 15, angle: 135 },
  "top-right": { offsetX: -15, offsetY: 15, angle: 45 },
  "diffused": { offsetX: 0, offsetY: 10, angle: 90 },
  "dramatic-side": { offsetX: 25, offsetY: 8, angle: 160 },
};

/**
 * Get depth blur amounts scaled to canvas size
 * On a 1080px canvas, blur looks natural. Scale proportionally for other sizes.
 * @param {number} canvasWidth - Canvas width in pixels
 * @returns {Object} Scaled blur amounts
 */
function getDepthBlur(canvasWidth) {
  const scale = canvasWidth / 1080; // Base scale for 1080px canvas
  return {
    far: Math.round(8 * scale),     // Far background elements
    mid: Math.round(4 * scale),     // Mid-distance elements
    near: Math.round(2 * scale),    // Near foreground elements
    sharp: 0,                        // Product and key elements
  };
}

/**
 * Fetch image as buffer
 */
async function fetchImageBuffer(url) {
  if (!url) return null;

  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch: ${response.status}`);
    }
    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch (error) {
    console.error(`[Composite] Failed to fetch ${url}:`, error.message);
    return null;
  }
}

/**
 * Remove background from product image using BiRefNet
 * Creates alpha channel for proper edge feathering during compositing
 *
 * @param {string} imageUrl - URL of the product image
 * @returns {Promise<Buffer|null>} Processed image buffer or null on failure
 */
async function removeProductBackground(imageUrl) {
  try {
    const fal = getFalClient();

    console.log("[Composite] Removing background from product image...");

    const bgRemoved = await subscribeWithTimeout(
      fal,
      "fal-ai/birefnet",
      {
        input: {
          image_url: imageUrl,
          model: "General Use (Heavy)", // Heavy model for better product isolation
          operating_resolution: "1024x1024",
          output_format: "png",
        },
      },
      { operation: "Product background removal", timeout: 45000 }
    );

    const bgRemovedData = bgRemoved.data || bgRemoved;
    if (bgRemovedData.image?.url) {
      console.log("[Composite] Product background removed successfully");

      // Fetch the processed image as buffer
      const response = await fetch(bgRemovedData.image.url);
      const buffer = Buffer.from(await response.arrayBuffer());

      return buffer;
    }

    throw new Error("No image URL in BiRefNet response");
  } catch (error) {
    console.warn("[Composite] Product background removal failed, using original:", error.message);
    return null;
  }
}

/**
 * Clean background removal artifacts from product images
 *
 * BiRefNet can leave edge artifacts:
 * 1. Grey/white halos from premultiplied alpha
 * 2. Semi-transparent edge pixels with original background color
 *
 * This function:
 * 1. Erodes alpha slightly to remove fringe pixels
 * 2. Cleans up edge artifacts for clean compositing
 *
 * @param {Buffer} buffer - Image buffer from BiRefNet
 * @returns {Promise<Buffer>} Cleaned image buffer
 */
async function cleanProductEdges(buffer) {
  try {
    const metadata = await sharp(buffer).metadata();

    if (!metadata.hasAlpha) {
      return buffer;
    }

    // Step 1: Extract channels
    const rgb = await sharp(buffer).removeAlpha().toBuffer();
    const alpha = await sharp(buffer).extractChannel(3).toBuffer();

    // Step 2: Erode alpha to remove fringe pixels
    // blur → threshold removes semi-transparent edge pixels that contain background color
    const erodedAlpha = await sharp(alpha)
      .blur(0.8)           // Slightly more aggressive than element cleaning
      .threshold(30)       // Remove pixels below 30/255 transparency
      .blur(0.5)           // Soften the result for natural edges
      .toBuffer();

    // Step 3: Recombine with eroded alpha
    // The eroded alpha removes the grey fringe pixels entirely
    const result = await sharp(rgb)
      .joinChannel(erodedAlpha)
      .png()
      .toBuffer();

    console.log("[Composite] Cleaned product edges (removed grey halos)");
    return result;
  } catch (error) {
    console.warn("[Composite] Product edge cleaning failed:", error.message);
    return buffer;
  }
}

/**
 * Create a shadow layer for an image
 *
 * Creates a proper drop shadow by:
 * 1. Extracting the alpha channel as a silhouette mask
 * 2. Blurring the mask for soft edges
 * 3. Creating a colored shadow using the mask (matches ambient temperature)
 *
 * @param {Buffer} imageBuffer - Image to create shadow for
 * @param {Object} config - Shadow configuration { offsetX, offsetY }
 * @param {number} canvasWidth - Canvas width
 * @param {number} canvasHeight - Canvas height
 * @param {Object} options - Additional options
 * @param {Object} options.colorTemp - Background color temperature for ambient shadow color
 */
async function createShadow(imageBuffer, config, canvasWidth, canvasHeight, options = {}) {
  const { offsetX, offsetY } = config;
  // Enhanced shadows have more blur and opacity (from quality adjustment flags)
  const enhanced = options.enhanced || false;
  const blurAmount = enhanced ? 28 : 20;
  const shadowOpacity = enhanced ? 0.4 : 0.3;

  // Get ambient shadow color based on background temperature
  const shadowColor = options.colorTemp
    ? deriveAmbientShadowColor(options.colorTemp)
    : { r: 25, g: 25, b: 25 };

  try {
    // Get image metadata
    const metadata = await sharp(imageBuffer).metadata();

    // 1. Extract alpha channel as grayscale mask
    // White = opaque (where object is), Black = transparent
    const alphaMask = await sharp(imageBuffer)
      .ensureAlpha()
      .extractChannel(3)
      .blur(blurAmount)
      .toBuffer();

    // 2. Create colored shadow base and use alpha mask to cut the shape
    const shadowBuffer = await sharp({
      create: {
        width: metadata.width,
        height: metadata.height,
        channels: 4,
        background: { ...shadowColor, alpha: shadowOpacity },
      },
    })
      .composite([
        {
          input: alphaMask,
          blend: "dest-in", // Keep shadow only where mask is white
        },
      ])
      .png()
      .toBuffer();

    console.log(`[Composite] Created shadow with ambient color rgb(${shadowColor.r},${shadowColor.g},${shadowColor.b})`);

    return {
      buffer: shadowBuffer,
      offsetX,
      offsetY,
    };
  } catch (error) {
    console.error("[Composite] Shadow creation failed:", error.message);
    return null;
  }
}

/**
 * Apply blur to an image
 */
async function applyBlur(imageBuffer, blurAmount) {
  if (!blurAmount || blurAmount < 1) {
    return imageBuffer;
  }

  return sharp(imageBuffer)
    .blur(blurAmount)
    .toBuffer();
}

/**
 * Add subtle edge feathering to an image
 *
 * This softens hard cutout edges by slightly blurring the alpha channel,
 * making composited elements blend more naturally into the scene.
 *
 * @param {Buffer} imageBuffer - Image with alpha channel
 * @param {number} radius - Feather radius in pixels (default: 2)
 * @returns {Promise<Buffer>} Image with softened edges
 */
async function addEdgeFeather(imageBuffer, radius = 2) {
  if (radius < 1) {
    return imageBuffer;
  }

  try {
    const metadata = await sharp(imageBuffer).metadata();

    // Only feather if image has alpha channel
    if (!metadata.hasAlpha) {
      return imageBuffer;
    }

    // Extract the alpha channel
    const alpha = await sharp(imageBuffer)
      .extractChannel(3)
      .toBuffer();

    // Apply subtle blur to alpha channel for soft edges
    const featheredAlpha = await sharp(alpha)
      .blur(radius)
      .toBuffer();

    // Extract RGB channels
    const rgb = await sharp(imageBuffer)
      .removeAlpha()
      .toBuffer();

    // Recombine RGB with feathered alpha
    const result = await sharp(rgb)
      .joinChannel(featheredAlpha)
      .png()
      .toBuffer();

    return result;
  } catch (error) {
    console.warn("[Composite] Edge feathering failed:", error.message);
    return imageBuffer;
  }
}

/**
 * Position and resize an element on canvas
 *
 * @param {Buffer} imageBuffer - Image to position
 * @param {Object} spec - Position specification
 * @param {number} canvasWidth - Canvas width
 * @param {number} canvasHeight - Canvas height
 * @param {Object} options - Additional options
 * @param {boolean} options.featherEdge - Apply edge feathering (default: true for elements)
 * @param {number} options.featherRadius - Feather radius in pixels (default: 2)
 * @param {string} options.blendMode - Sharp blend mode (default: "over")
 */
async function positionElement(imageBuffer, spec, canvasWidth, canvasHeight, options = {}) {
  const {
    featherEdge = false, // Default off, enabled for elements in compositeAd
    featherRadius = 2,
    blendMode = "over", // Supports: over, screen, multiply, overlay, soft-light, hard-light
  } = options;

  const metadata = await sharp(imageBuffer).metadata();

  // Calculate scaled dimensions
  const scale = spec.scale || 0.5;
  let targetWidth = Math.round(canvasWidth * scale);
  let targetHeight = Math.round((metadata.height / metadata.width) * targetWidth);

  // CLAMP: Ensure element fits within canvas bounds (Sharp composite requirement)
  // This preserves creative positioning - elements can still bleed off edges,
  // they just get trimmed at the canvas boundary during composite
  if (targetWidth > canvasWidth) {
    const ratio = canvasWidth / targetWidth;
    targetWidth = canvasWidth;
    targetHeight = Math.round(targetHeight * ratio);
  }
  if (targetHeight > canvasHeight) {
    const ratio = canvasHeight / targetHeight;
    targetHeight = canvasHeight;
    targetWidth = Math.round(targetWidth * ratio);
  }

  // Resize (now guaranteed to fit canvas)
  let resized = await sharp(imageBuffer)
    .resize(targetWidth, targetHeight, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .toBuffer();

  // Apply edge feathering for smoother integration
  if (featherEdge) {
    resized = await addEdgeFeather(resized, featherRadius);

    // Re-check dimensions after feathering (can expand slightly due to blur)
    const featheredMeta = await sharp(resized).metadata();
    if (featheredMeta.width > canvasWidth || featheredMeta.height > canvasHeight) {
      resized = await sharp(resized)
        .resize(Math.min(featheredMeta.width, canvasWidth), Math.min(featheredMeta.height, canvasHeight), {
          fit: "inside",
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .toBuffer();
    }
  }

  // Calculate position based on anchor
  const anchor = spec.anchor || "center";
  let left = Math.round(spec.x * canvasWidth);
  let top = Math.round(spec.y * canvasHeight);

  // Adjust based on anchor point
  switch (anchor) {
    case "center":
      left -= Math.round(targetWidth / 2);
      top -= Math.round(targetHeight / 2);
      break;
    case "top-left":
      // No adjustment needed
      break;
    case "top-right":
      left -= targetWidth;
      break;
    case "bottom-left":
      top -= targetHeight;
      break;
    case "bottom-right":
      left -= targetWidth;
      top -= targetHeight;
      break;
    case "bottom-center":
      left -= Math.round(targetWidth / 2);
      top -= targetHeight;
      break;
    case "top-center":
      left -= Math.round(targetWidth / 2);
      break;
  }

  // Handle edge bleeding
  if (spec.bleeds_edge) {
    // Allow element to extend beyond canvas
    // (will be cropped naturally by Sharp)
  }

  return {
    buffer: resized,
    left: Math.max(-targetWidth / 2, left), // Allow partial off-canvas
    top: Math.max(-targetHeight / 2, top),
    width: targetWidth,
    height: targetHeight,
    blend: blendMode, // Pass blend mode through for compositing
  };
}

/**
 * Create ambient occlusion shadow at the base of an element
 * This creates a "grounded" effect where elements meet the background
 *
 * @param {Buffer} imageBuffer - Image to create AO for
 * @param {Object} spec - Position specification
 * @param {number} canvasWidth - Canvas width
 * @param {number} canvasHeight - Canvas height
 * @returns {Promise<Object>} AO layer { buffer, top, left }
 */
async function createAmbientOcclusion(imageBuffer, spec, canvasWidth, canvasHeight) {
  try {
    const metadata = await sharp(imageBuffer).metadata();
    const scale = spec.scale || 0.5;
    const targetWidth = Math.round(canvasWidth * scale);

    // Create a small elliptical shadow at the base
    const aoWidth = Math.round(targetWidth * 0.6);
    const aoHeight = Math.round(targetWidth * 0.08);

    // Create gradient ellipse
    const aoBuffer = await sharp({
      create: {
        width: aoWidth,
        height: aoHeight,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0.15 },
      },
    })
      .blur(Math.max(1, Math.round(aoHeight * 0.5)))
      .png()
      .toBuffer();

    // Position at base of element
    const left = Math.round(spec.x * canvasWidth - aoWidth / 2);
    const top = Math.round(spec.y * canvasHeight + (targetWidth * 0.4)); // Below center

    return { buffer: aoBuffer, left, top };
  } catch (error) {
    console.warn("[Composite] AO creation failed:", error.message);
    return null;
  }
}

/**
 * Add specular highlight to a product image
 * Creates a subtle "shine" effect based on lighting direction
 *
 * @param {Buffer} productBuffer - Product image buffer
 * @param {string} lightingDirection - Direction of light source
 * @returns {Promise<Buffer>} Product with highlight
 */
async function addSpecularHighlight(productBuffer, lightingDirection) {
  try {
    const metadata = await sharp(productBuffer).metadata();

    // Calculate highlight position based on lighting
    const highlightPositions = {
      "top-left": { x: 0.3, y: 0.2 },
      "top-right": { x: 0.7, y: 0.2 },
      "diffused": { x: 0.5, y: 0.15 },
      "dramatic-side": { x: 0.2, y: 0.25 },
    };

    const pos = highlightPositions[lightingDirection] || highlightPositions["top-left"];
    const highlightSize = Math.round(Math.min(metadata.width, metadata.height) * 0.15);

    // Create radial gradient highlight
    const highlightBuffer = await sharp({
      create: {
        width: highlightSize,
        height: highlightSize,
        channels: 4,
        background: { r: 255, g: 255, b: 250, alpha: 0.25 },
      },
    })
      .blur(Math.max(1, Math.round(highlightSize * 0.4)))
      .png()
      .toBuffer();

    // Composite highlight onto product with screen blend
    const result = await sharp(productBuffer)
      .composite([{
        input: highlightBuffer,
        top: Math.round(pos.y * metadata.height - highlightSize / 2),
        left: Math.round(pos.x * metadata.width - highlightSize / 2),
        blend: "screen",
      }])
      .png()
      .toBuffer();

    console.log("[Composite] Added specular highlight to product");
    return result;
  } catch (error) {
    console.warn("[Composite] Specular highlight failed:", error.message);
    return productBuffer;
  }
}

/**
 * Composite all layers into final image
 *
 * @param {Object} context - Pipeline context
 * @param {Object} options - Compositing options
 * @param {Array} options.textBehindProductLayers - Text layers to render behind product
 * @returns {Promise<Object>} Composite result
 */
export async function compositeAd(context, options = {}) {
  const {
    canvas,
    background,
    hero,
    elements,
    layout,
    creativeDirection,
    brandKit,
    _qualityAdjustments, // Read quality adjustment flags from pipeline
  } = context;

  const { textBehindProductLayers = [] } = options;

  console.log("[Composite] Starting layer assembly...");

  // Apply quality adjustment flags if present (from retry logic)
  const qualityFlags = _qualityAdjustments || {};
  if (Object.keys(qualityFlags).length > 0) {
    console.log("[Composite] Applying quality adjustments:", Object.keys(qualityFlags).join(", "));
  }

  // Get energy-based color strategy for this ad
  const energyLevel = creativeDirection?.energy_level || "moderate";
  const colorStrategy = getColorStrategyForEnergy(energyLevel);

  // CRIT-4: Cap intensity values to prevent over-processing on retries
  const MAX_INTENSITY = 1.5;

  // Adjust matching intensities based on energy strategy + quality flags
  // Quality flags override energy strategy if they increase intensity (but capped)
  const colorMatchIntensity = Math.min(
    MAX_INTENSITY,
    qualityFlags.increaseColorMatching
      ? Math.max(0.6, colorStrategy.tempIntensity)
      : colorStrategy.tempIntensity
  );
  const luminosityMatchIntensity = Math.min(
    MAX_INTENSITY,
    qualityFlags.increaseColorMatching
      ? Math.max(0.35, colorStrategy.luminosityIntensity)
      : colorStrategy.luminosityIntensity
  );
  const saturationMatchIntensity = Math.min(
    MAX_INTENSITY,
    qualityFlags.increaseCohesion
      ? Math.max(0.35, colorStrategy.saturationIntensity)
      : colorStrategy.saturationIntensity
  );
  const enhanceShadows = qualityFlags.enhanceShadows || false;

  console.log(`[Composite] Using ${energyLevel} energy strategy: temp=${colorMatchIntensity}, lum=${luminosityMatchIntensity}, sat=${saturationMatchIntensity}`);

  const { width, height } = canvas;
  const lightingDirection = creativeDirection?.lighting_direction || "top-left";
  const shadowConfig = SHADOW_CONFIGS[lightingDirection];

  // Get scaled depth blur for this canvas size
  const depthBlur = getDepthBlur(width);

  // Start with base canvas
  let composite = sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 245, g: 245, b: 245, alpha: 1 },
    },
  });

  const layers = [];

  // Layer 0: Background
  // Analyze background for full matching (temp, luminosity, saturation)
  let backgroundAnalysis = null;
  let bgBuffer = null;

  if (background?.url) {
    bgBuffer = await fetchImageBuffer(background.url);
    if (bgBuffer) {
      const resizedBg = await sharp(bgBuffer)
        .resize(width, height, { fit: "cover" })
        .toBuffer();
      layers.push({ input: resizedBg, top: 0, left: 0 });
      console.log("[Composite] Added background layer");

      // Full background analysis for comprehensive matching
      try {
        backgroundAnalysis = await analyzeLayerFull(resizedBg);
        console.log(`[Composite] Background: temp=${backgroundAnalysis.colorTemp.temperature}, lum=${(backgroundAnalysis.luminosity.luminosity * 100).toFixed(0)}%, sat=${(backgroundAnalysis.saturation.saturation * 100).toFixed(0)}%`);
      } catch (e) {
        console.warn("[Composite] Could not analyze background:", e.message);
      }
    }
  } else if (background?.color) {
    // Solid color fallback
    const colorBg = await sharp({
      create: {
        width,
        height,
        channels: 4,
        background: hexToRgba(background.color),
      },
    }).png().toBuffer();
    layers.push({ input: colorBg, top: 0, left: 0 });
    bgBuffer = colorBg;

    // CRIT-5: Generate analysis for solid color backgrounds
    // This ensures elements are still color-matched to fallback backgrounds
    try {
      backgroundAnalysis = await analyzeLayerFull(colorBg);
      console.log(`[Composite] Fallback background: temp=${backgroundAnalysis.colorTemp.temperature}, lum=${(backgroundAnalysis.luminosity.luminosity * 100).toFixed(0)}%, sat=${(backgroundAnalysis.saturation.saturation * 100).toFixed(0)}%`);
    } catch (e) {
      console.warn("[Composite] Could not analyze fallback background:", e.message);
    }
  }

  // Layers 1-3: Far elements (blurred, fully matched, edge-feathered)
  const farElements = (elements || []).filter((e) => e.depth === "far");
  for (const element of farElements) {
    if (element.url) {
      let elemBuffer = await fetchImageBuffer(element.url);
      if (elemBuffer) {
        // Full layer matching (temp, luminosity, saturation) - uses quality adjustment flags
        if (backgroundAnalysis) {
          elemBuffer = await matchLayerFull(elemBuffer, backgroundAnalysis, {
            tempIntensity: colorMatchIntensity,
            luminosityIntensity: luminosityMatchIntensity,
            saturationIntensity: saturationMatchIntensity,
          });
        }
        const blurred = await applyBlur(elemBuffer, element.blur || depthBlur.far);
        // Enable edge feathering for elements to help them blend naturally
        const positioned = await positionElement(blurred, element, width, height, {
          featherEdge: true,
          featherRadius: 3, // Slightly more feathering for far elements
          blendMode: element.blendMode || "over",
        });
        layers.push({
          input: positioned.buffer,
          top: Math.round(positioned.top),
          left: Math.round(positioned.left),
          blend: positioned.blend,
        });
        console.log(`[Composite] Added far element: ${element.type}`);
      }
    }
  }

  // NEW: Layer for text behind product (z-index 2)
  if (textBehindProductLayers.length > 0) {
    console.log(`[Composite] Adding ${textBehindProductLayers.length} text-behind-product layers`);
    for (const textLayer of textBehindProductLayers) {
      if (textLayer.buffer) {
        layers.push({
          input: textLayer.buffer,
          top: Math.round(textLayer.position?.y || 0),
          left: Math.round(textLayer.position?.x || 0),
        });
      }
    }
  }

  // Track composited layers for quality check visibility
  const compositedLayers = {
    background: false,
    textBehindProduct: false,
    product: false,
    farElements: [],
    nearElements: [],
    logo: false,
    productContrastCheck: null,
  };

  // Layer 4-5: Product with ambient occlusion, shadow, and specular highlight
  if (hero?.type === "typography") {
    console.log("[Composite] Typography-first layout, skipping product layer");
  } else if (!hero?.image_url) {
    console.warn(`[Composite] WARNING: No product image URL. hero.type="${hero?.type}", hero.image_url=${hero?.image_url}`);
  } else if (hero?.image_url) {
    let heroBuffer = await fetchImageBuffer(hero.image_url);
    let heroHasAlpha = false;

    if (heroBuffer) {
      // Always apply background removal to product images for clean compositing
      // This creates an alpha channel enabling proper edge feathering
      const bgRemovedBuffer = await removeProductBackground(hero.image_url);
      if (bgRemovedBuffer) {
        // FIX: Clean edges FIRST before any color operations
        // This removes grey halos from BiRefNet background removal
        heroBuffer = await cleanProductEdges(bgRemovedBuffer);
        heroHasAlpha = true;
        console.log("[Composite] Using background-removed product image with cleaned edges");
      }

      // NOW apply color matching to cleaned image (after edge cleaning)
      // Use alpha-safe version for products to prevent grey halos on transparent areas
      if (backgroundAnalysis && heroHasAlpha) {
        // Alpha-safe matching: separates RGB from alpha, applies matching only to RGB
        // This prevents Sharp's modulate/recomb from affecting transparent pixels
        heroBuffer = await matchLayerFullAlphaSafe(heroBuffer, backgroundAnalysis, {
          tempIntensity: colorMatchIntensity * 0.6, // Reduced to preserve product look
          luminosityIntensity: luminosityMatchIntensity * 0.4, // Much less darkening
          saturationIntensity: saturationMatchIntensity * 0.5,
        });
        console.log("[Composite] Applied alpha-safe color matching to product");
      } else if (backgroundAnalysis) {
        // Non-alpha layers use standard matching
        heroBuffer = await matchLayerFull(heroBuffer, backgroundAnalysis, {
          tempIntensity: colorMatchIntensity * 0.9,
          luminosityIntensity: luminosityMatchIntensity * 0.8,
          saturationIntensity: saturationMatchIntensity * 0.75,
        });
        console.log("[Composite] Fully matched product to background");
      }

      // Check product-background contrast for visibility
      const productSpec = layout.product || { x: 0.5, y: 0.5, scale: 0.5, anchor: "center" };
      compositedLayers.productContrastCheck = await checkProductBackgroundContrast(
        heroBuffer,
        backgroundAnalysis,
        productSpec
      );

      // Add specular highlight for premium look
      heroBuffer = await addSpecularHighlight(heroBuffer, lightingDirection);

      // Add ambient occlusion first (subtle ground shadow)
      const ao = await createAmbientOcclusion(heroBuffer, productSpec, width, height);
      if (ao) {
        layers.push({
          input: ao.buffer,
          top: ao.top,
          left: ao.left,
        });
        console.log("[Composite] Added ambient occlusion");
      }

      // Create and add drop shadow (with ambient color matching)
      // Enhanced shadows if quality check flagged shadow issues
      const shadow = await createShadow(heroBuffer, shadowConfig, width, height, {
        colorTemp: backgroundAnalysis?.colorTemp,
        enhanced: enhanceShadows, // From quality adjustment flags
      });
      if (shadow) {
        const shadowPositioned = await positionElement(shadow.buffer, productSpec, width, height);
        layers.push({
          input: shadowPositioned.buffer,
          top: Math.round(shadowPositioned.top + shadow.offsetY),
          left: Math.round(shadowPositioned.left + shadow.offsetX),
        });
      }

      // Add product with edge feathering if we have alpha channel from background removal
      const productPositioned = await positionElement(heroBuffer, productSpec, width, height, {
        featherEdge: heroHasAlpha, // Enable feathering if background was removed
        featherRadius: heroHasAlpha ? 2 : 0,
        blendMode: "over",
      });
      layers.push({
        input: productPositioned.buffer,
        top: Math.round(productPositioned.top),
        left: Math.round(productPositioned.left),
      });
      compositedLayers.product = true;
      console.log(`[Composite] Added product layer${heroHasAlpha ? " with edge feathering" : ""}`);
    } else {
      // HIGH-3: Fail the step if product layer is critical but missing
      // For product-focused ads (not typography-first), this is a critical failure
      console.error("[Composite] CRITICAL: Failed to fetch product image");
      compositedLayers.productError = "Failed to fetch product image";

      // If hero strategy requires product, this is a hard failure
      const heroStrategy = context.creativeDirection?.hero_strategy || "product";
      if (heroStrategy === "product" || heroStrategy === "product-hero") {
        throw new Error("Product image required but failed to fetch. Cannot continue with product-focused ad.");
      } else {
        console.warn("[Composite] Continuing without product layer (typography-first mode)");
      }
    }
  }

  // Layers 6-7: Near elements (less blur, fully matched, edge-feathered)
  const nearElements = (elements || []).filter((e) => e.depth === "near");
  for (const element of nearElements) {
    if (element.url) {
      let elemBuffer = await fetchImageBuffer(element.url);
      if (elemBuffer) {
        // Full layer matching - uses quality adjustment flags
        if (backgroundAnalysis) {
          elemBuffer = await matchLayerFull(elemBuffer, backgroundAnalysis, {
            tempIntensity: colorMatchIntensity * 0.9, // Slightly less for near elements
            luminosityIntensity: luminosityMatchIntensity * 0.8,
            saturationIntensity: saturationMatchIntensity * 0.75,
          });
        }
        const blurred = await applyBlur(elemBuffer, element.blur || depthBlur.near);
        // Enable edge feathering for elements to help them blend naturally
        const positioned = await positionElement(blurred, element, width, height, {
          featherEdge: true,
          featherRadius: 2, // Less feathering for near elements (sharper focus)
          blendMode: element.blendMode || "over",
        });
        layers.push({
          input: positioned.buffer,
          top: Math.round(positioned.top),
          left: Math.round(positioned.left),
          blend: positioned.blend,
        });
        console.log(`[Composite] Added near element: ${element.type}`);
      }
    }
  }

  // Layer 8: Logo (ENH-7: subtle color matching to prevent "pasted on" look)
  if (brandKit?.logo_url) {
    let logoBuffer = await fetchImageBuffer(brandKit.logo_url);
    if (logoBuffer) {
      // ENH-7: Apply very subtle color matching to logo
      // This helps the logo feel integrated without changing its brand colors significantly
      // Using low intensity values to preserve brand identity while improving cohesion
      if (backgroundAnalysis) {
        try {
          logoBuffer = await matchLayerFull(logoBuffer, backgroundAnalysis, {
            tempIntensity: 0.15,        // Very subtle temperature shift
            luminosityIntensity: 0.1,   // Minimal luminosity adjustment
            saturationIntensity: 0.1,   // Minimal saturation adjustment
          });
          console.log("[Composite] Applied subtle color matching to logo");
        } catch (e) {
          console.warn("[Composite] Logo color matching failed, using original:", e.message);
        }
      }

      const logoSpec = layout.logo || { x: 0.92, y: 0.08, scale: 0.1, anchor: "top-right" };
      const logoPositioned = await positionElement(logoBuffer, logoSpec, width, height);
      layers.push({
        input: logoPositioned.buffer,
        top: Math.round(logoPositioned.top),
        left: Math.round(logoPositioned.left),
      });
      console.log("[Composite] Added logo layer");
    }
  }

  // Apply all layers
  try {
    const compositeBuffer = await composite
      .composite(layers)
      .png()
      .toBuffer();

    console.log(`[Composite] Complete - ${layers.length} layers assembled`);

    // Update tracking for background
    if (bgBuffer) compositedLayers.background = true;
    if (textBehindProductLayers.length > 0) compositedLayers.textBehindProduct = true;

    return {
      composite: {
        buffer: compositeBuffer,
        layerCount: layers.length,
        width,
        height,
        backgroundAnalysis, // Pass analysis for typography contrast checking
        compositedLayers, // Track which layers were successfully composited
      },
    };
  } catch (error) {
    console.error("[Composite] Assembly failed:", error.message);
    throw error;
  }
}

/**
 * Convert hex color to RGBA object
 */
function hexToRgba(hex, alpha = 1) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) {
    return { r: 245, g: 245, b: 245, alpha };
  }
  return {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16),
    alpha,
  };
}

/**
 * Save composite buffer to file/URL
 */
export async function saveComposite(buffer, supabase, userId, adId) {
  try {
    const filename = `ad_${adId}_composite.png`;
    const path = `${userId}/${filename}`;

    const { error } = await supabase.storage
      .from("ads")
      .upload(path, buffer, {
        contentType: "image/png",
        upsert: true,
      });

    if (error) {
      throw error;
    }

    const { data: urlData } = supabase.storage
      .from("ads")
      .getPublicUrl(path);

    return urlData.publicUrl;
  } catch (error) {
    console.error("[Composite] Save failed:", error.message);
    return null;
  }
}
