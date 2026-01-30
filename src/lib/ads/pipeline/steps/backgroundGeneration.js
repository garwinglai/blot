/**
 * Step 6: Background Generation
 *
 * Generates backgrounds using Fal/Flux with two modes:
 *
 * 1. CLEAN backgrounds (DEFAULT):
 *    - Simple gradients, subtle textures, atmospheric/organic effects
 *    - Prevents realistic scenes (furniture, rooms, interiors)
 *    - Brand-contextual elements (e.g., warm glow for pet brands, dewy mist for skincare)
 *
 * 2. TEXTURED backgrounds (legacy, opt-in):
 *    - Paper/fabric/concrete textures with depth
 *    - Only for brands where realistic textures are on-brand
 *
 * Key principles:
 * - Match brand colors as guidance
 * - Use creative direction's background_approach for style decisions
 * - Professional advertising feel
 *
 * ControlNet Integration:
 * - Uses depth masks for layout-aware generation
 * - Text zones get flat/simple backgrounds (easier to read text)
 * - Hero zones get more detail (visual interest)
 */

import { getFalClient } from "@/services/fal/client";
import { generateWithMaskBuffer } from "@/services/fal/controlnet";
import { generateMask, getTemplate, LAYOUT_TEMPLATES } from "@/services/masks";
import { subscribeWithTimeout } from "../utils/falTimeout";

/**
 * Determine the format key from canvas dimensions
 * @param {Object} canvas - Canvas with width and height
 * @returns {string} Format key: "square", "portrait", or "wide"
 */
function getFormatFromCanvas(canvas) {
  const ratio = canvas.width / canvas.height;

  if (Math.abs(ratio - 1) < 0.1) return "square";
  if (ratio > 1.2) return "wide";
  return "portrait";
}

/**
 * Select the best template based on layout configuration
 * Maps layout structure to predefined templates
 *
 * IMPROVED: Now considers actual text width to avoid mask/layout mismatch
 *
 * @param {Object} layout - Layout from layout design step
 * @returns {string|null} Template key or null if no match
 */
function selectTemplateFromLayout(layout) {
  if (!layout) return null;

  // BUG-6: Validate layout position values with defaults
  // This prevents undefined comparisons when layout data is incomplete
  const headline = { x: 0.5, y: 0.5, ...(layout.headline || {}) };
  const product = { x: 0.5, y: 0.5, ...(layout.product || {}) };

  // NEW: Calculate actual space usage, not just position
  const textMaxWidth = layout.headline?.max_width || 0.5;

  // NEW: Check if layout is centered (balanced)
  const isCentered = Math.abs(headline.x - 0.5) < 0.15 && Math.abs(product.x - 0.5) < 0.2;

  if (isCentered) {
    // Centered layouts: use full-canvas soft gradient or minimal mask
    console.log("[Background] Centered layout detected, using centered-minimal template");
    return "centered-minimal";
  }

  // Text at top, product at bottom (most common portrait)
  if (headline.y < 0.25 && product.y > 0.4) {
    return "text-top-hero-bottom";
  }

  // Text at bottom, product at top
  if (headline.y > 0.5 && product.y < 0.4) {
    return "text-bottom-hero-top";
  }

  // Text on left side - IMPROVED: only use if text actually takes significant width
  // Previous bug: selected left-right when text was at x=0.08 with max_width=0.4
  // This meant 40% width starting at 8% = 8-48% of canvas, but mask was 0-40%
  if (headline.x < 0.3 && product.x > 0.5 && textMaxWidth > 0.35) {
    console.log("[Background] Using text-left-hero-right (text width sufficient)");
    return "text-left-hero-right";
  }

  // NEW: For narrow left text, use top-bottom instead (better visual result)
  if (headline.x < 0.3 && product.x > 0.5 && textMaxWidth <= 0.35) {
    console.log("[Background] Narrow left text, using top-bottom gradient instead");
    return "text-top-hero-bottom";
  }

  // Text behind product (overlay style)
  if (layout.text_behind_product && layout.text_behind_product.length > 0) {
    return "bold-overlay";
  }

  // Full bleed immersive
  if (layout.immersive || layout.full_bleed) {
    return "full-bleed";
  }

  // Default to centered-minimal for unknown layouts (safest option)
  return "centered-minimal";
}

/**
 * Check if ControlNet should be used for this generation
 * @param {Object} context - Pipeline context
 * @returns {boolean} Whether to use ControlNet
 */
function shouldUseControlNet(context) {
  // Check if ControlNet is explicitly disabled
  if (context._adjustments?.disableControlNet) {
    return false;
  }

  // Use ControlNet if we have a valid layout
  const templateKey = selectTemplateFromLayout(context.layout);
  return templateKey !== null;
}

/**
 * Validate FAL API response and extract images
 * @param {Object} result - FAL API response
 * @param {string} context - Context for error messages
 * @returns {Object[]} Array of image objects with url property
 * @throws {Error} If response is invalid
 */
function validateFalResponse(result, context = "generation") {
  // FAL responses can have images at different paths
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
 * Background style templates based on brand energy (LEGACY - used only for "textured" type)
 */
const BACKGROUND_STYLES = {
  minimal: {
    texture: "subtle paper texture, soft gradient",
    lighting: "soft diffused light, gentle shadows",
    detail: "clean, uncluttered, breathing room",
  },
  moderate: {
    texture: "subtle fabric or concrete texture, gentle depth",
    lighting: "professional studio lighting, soft shadows",
    detail: "balanced, some visual interest without clutter",
  },
  rich: {
    texture: "layered textures, depth, visual complexity",
    lighting: "dramatic lighting, interesting shadows",
    detail: "rich details, multiple focal points",
  },
};

/**
 * CLEAN background styles - default for most ads
 * Simple, uncluttered backgrounds that let the product shine
 */
const CLEAN_BACKGROUND_STYLES = {
  gradient: "smooth color gradient, seamless color transition, soft blend between tones",
  subtle_texture: "subtle noise texture, soft matte finish, gentle paper grain, smooth surface",
  atmospheric: "soft atmospheric depth, gentle light diffusion, ethereal glow, ambient lighting",
  organic: "soft organic shapes, natural bokeh effect, gentle blur transitions, smooth flowing forms",
};

/**
 * Negative prompts to prevent realistic scenes and complex backgrounds
 */
const CLEAN_BACKGROUND_NEGATIVES = [
  "no furniture",
  "no rooms",
  "no interiors",
  "no couches",
  "no chairs",
  "no realistic scenes",
  "no lifestyle imagery",
  "no environments",
  "no close-up fabric detail",
  "no wood grain detail",
  "NOT photorealistic scene",
  "NOT interior design",
  "NOT home decor",
];

/**
 * Lighting direction descriptions for prompts
 */
const LIGHTING_DIRECTIONS = {
  "top-left": "light coming from top-left, shadows falling bottom-right",
  "top-right": "light coming from top-right, shadows falling bottom-left",
  "diffused": "soft diffused lighting from multiple angles, minimal shadows",
  "dramatic-side": "dramatic side lighting, strong contrast, deep shadows",
};

/**
 * Color mood descriptions
 */
const COLOR_MOODS = {
  warm: "warm golden tones, sunset hues, cozy feeling",
  cool: "cool blue tones, modern, fresh feeling",
  neutral: "balanced neutral tones, professional, clean",
};

/**
 * Build a CLEAN background prompt - simple, uncluttered, design-focused
 * This is the DEFAULT for most ads.
 * @param {Object} context - Pipeline context
 */
function buildCleanBackgroundPrompt(context) {
  const { creativeDirection, brandKit, _qualityAdjustments } = context;
  const adjustments = _qualityAdjustments || {};
  const bgApproach = creativeDirection.background_approach || {};

  // Get the style and contextual elements from creative direction
  const style = bgApproach.style || "gradient";
  const contextualElements = bgApproach.contextual_elements || "";

  // Get base style description
  const baseStyle = CLEAN_BACKGROUND_STYLES[style] || CLEAN_BACKGROUND_STYLES.gradient;

  // Get brand colors
  const brandColors = brandKit.colors || [];
  const primaryColor = brandColors.find(c => c.role === "primary")?.hex ||
    brandColors[0]?.hex;
  const accentColor = brandColors.find(c => c.role === "accent")?.hex ||
    brandColors[1]?.hex;

  // Build color guidance
  let colorGuidance;
  if (primaryColor) {
    colorGuidance = `color palette harmonizing with ${primaryColor}`;
    if (accentColor) {
      colorGuidance += `, subtle accent hints of ${accentColor}`;
    }
  } else {
    colorGuidance = "professional, harmonious color palette";
  }

  // Get color mood
  const colorMood = creativeDirection.color_approach?.background_mood || "neutral";
  const moodDesc = COLOR_MOODS[colorMood] || COLOR_MOODS.neutral;

  // Build prompt parts
  const promptParts = [
    "Clean advertising background",
    baseStyle,
    contextualElements, // Brand-specific atmospheric/organic additions from creative direction
    colorGuidance,
    moodDesc,
    "flat design aesthetic",
    "minimalist composition",
    "smooth transitions",
    "no text, no logos, no products, no people",
    ...CLEAN_BACKGROUND_NEGATIVES,
    "high quality, smooth edges, professional finish",
  ].filter(Boolean);

  // Apply quality adjustments if present
  if (adjustments.increaseWarmth) {
    promptParts.push("warm golden undertones", "cozy warmth");
  }
  if (adjustments.softenBackground) {
    promptParts.push("extra soft", "gentle blur", "dreamy quality");
  }

  const prompt = promptParts.join(", ");
  console.log(`[Background] Using CLEAN background style: ${style}`);

  return prompt;
}

/**
 * Build a TEXTURED background prompt (legacy behavior)
 * Only used when background_approach.type === "textured"
 * @param {Object} context - Pipeline context including optional _qualityAdjustments
 */
function buildTexturedBackgroundPrompt(context) {
  const { creativeDirection, analysis, brandKit, _qualityAdjustments } = context;
  const adjustments = _qualityAdjustments || {};

  const density = brandKit.visual_profile?.density || "moderate";
  const styleTemplate = { ...BACKGROUND_STYLES[density] || BACKGROUND_STYLES.moderate };

  const lightingDir = creativeDirection.lighting_direction || "top-left";
  const lightingDesc = LIGHTING_DIRECTIONS[lightingDir] || LIGHTING_DIRECTIONS["top-left"];

  const colorMood = creativeDirection.color_approach?.background_mood || "neutral";
  let colorDesc = COLOR_MOODS[colorMood] || COLOR_MOODS.neutral;

  // Get brand colors for STRONG guidance - brand colors should dominate
  const brandColors = brandKit.colors || [];
  const primaryColor = brandColors.find(c => c.role === "primary")?.hex ||
    brandColors[0]?.hex ||
    analysis.available_assets?.primary_color;
  const accentColor = brandColors.find(c => c.role === "accent")?.hex ||
    brandColors[1]?.hex;

  // Strengthen brand color guidance - not optional inspiration
  let colorGuidance;
  if (primaryColor) {
    colorGuidance = [
      `DOMINANT COLOR: ${primaryColor}`,
      `color scheme harmonious with ${primaryColor}`,
      `${primaryColor} tones must be visible in 30-50% of the background`,
      accentColor ? `complementary accent hints of ${accentColor}` : colorDesc,
    ].join(", ");
  } else {
    colorGuidance = colorDesc;
  }

  // Get industry/category context
  const industry = analysis.brand_summary?.core_offering || brandKit.industry || "product";

  // Build additional prompts based on quality adjustments
  const additionalPrompts = [];
  const negativePrompts = [];

  // Log when adjustments are being applied
  if (Object.keys(adjustments).length > 0) {
    console.log(`[Background] Applying quality adjustments: ${Object.keys(adjustments).join(", ")}`);
  }

  // Soften background - avoid industrial/harsh styles
  if (adjustments.softenBackground) {
    additionalPrompts.push("soft organic textures", "warm and inviting atmosphere", "gentle gradients");
    negativePrompts.push("NOT industrial", "NOT concrete", "NOT machinery", "NOT harsh", "NOT cold metal");
  }

  // Avoid specific styles identified in quality issues
  if (adjustments.avoidStyles?.length > 0) {
    negativePrompts.push(...adjustments.avoidStyles.map(s => `NOT ${s}`));
  }

  // Increase warmth for cold/sterile backgrounds
  if (adjustments.increaseWarmth) {
    additionalPrompts.push("warm golden tones", "cozy atmosphere", "inviting warmth");
    colorGuidance += ", warm undertones";
  }

  // Enhance focal area for better visual hierarchy
  if (adjustments.enhanceFocalArea) {
    additionalPrompts.push("clear visual focal region", "defined center of interest", "subtle vignette effect");
    styleTemplate.detail = (styleTemplate.detail || "") + ", clear visual hierarchy";
  }

  // Increase luxury/premium feel
  if (adjustments.increaseLuxury) {
    additionalPrompts.push("premium quality", "sophisticated elegance", "luxurious finish");
    styleTemplate.texture = (styleTemplate.texture || "") + ", high-end materials";
  }

  // Simplify busy/cluttered backgrounds
  if (adjustments.simplifyBackground) {
    additionalPrompts.push("minimal design", "clean composition", "uncluttered");
    negativePrompts.push("NOT busy", "NOT cluttered", "NOT complex patterns");
  }

  // Build the prompt with stronger brand color requirements
  const promptParts = [
    `Abstract advertising background for ${industry} brand`,
    styleTemplate.texture,
    styleTemplate.lighting,
    lightingDesc,
    colorGuidance,
    styleTemplate.detail,
    ...additionalPrompts,
    "professional advertising quality",
    "no text, no logos, no products, no people",
    ...negativePrompts,
    "subtle depth and dimension",
    "8k, high quality, commercial photography style",
  ].filter(Boolean);

  const prompt = promptParts.join(", ");
  console.log(`[Background] Using TEXTURED background style`);

  return prompt;
}

/**
 * Build a background generation prompt
 * Routes to clean or textured based on creative direction
 * @param {Object} context - Pipeline context including optional _qualityAdjustments
 */
function buildBackgroundPrompt(context) {
  const { creativeDirection, analysis, brandKit, _qualityAdjustments } = context;
  const adjustments = _qualityAdjustments || {};

  // Check background type from creative direction (default to "clean")
  const bgType = creativeDirection?.background_approach?.type || "clean";

  if (bgType === "clean") {
    return buildCleanBackgroundPrompt(context);
  }

  // Fall back to textured for legacy or explicitly textured requests
  return buildTexturedBackgroundPrompt(context);
}

/**
 * Generate background image with optional ControlNet layout awareness
 * @param {Object} context - Pipeline context
 * @returns {Promise<Object>} Background data
 */
export async function generateBackground(context) {
  const { canvas, creativeDirection, brandKit, layout, _qualityAdjustments } = context;

  // Log background type and if this is a regeneration
  const bgType = creativeDirection?.background_approach?.type || "clean";
  const bgStyle = creativeDirection?.background_approach?.style || "gradient";

  if (_qualityAdjustments && Object.keys(_qualityAdjustments).length > 0) {
    console.log(`[Background] Regenerating ${bgType} background with quality adjustments...`);
  } else {
    console.log(`[Background] Generating ${bgType} background (style: ${bgStyle})...`);
  }

  const prompt = buildBackgroundPrompt(context);
  console.log(`[Background] Prompt: ${prompt.slice(0, 150)}...`);

  // Check if we should use ControlNet for layout-aware generation
  const useControlNet = shouldUseControlNet(context);
  const templateKey = useControlNet ? selectTemplateFromLayout(layout) : null;

  if (useControlNet && templateKey) {
    console.log(`[Background] Using ControlNet with template: ${templateKey}`);
    return generateWithControlNetBackground(context, prompt, templateKey);
  }

  console.log("[Background] Using standard Flux Pro generation");
  return generateStandardBackground(context, prompt);
}

/**
 * Generate background using ControlNet with depth mask
 * @param {Object} context - Pipeline context
 * @param {string} prompt - Generation prompt
 * @param {string} templateKey - Layout template key
 * @returns {Promise<Object>} Background data
 */
async function generateWithControlNetBackground(context, prompt, templateKey) {
  const { canvas, creativeDirection, brandKit } = context;
  const format = getFormatFromCanvas(canvas);

  try {
    // Get the template for prompt hints
    const template = getTemplate(templateKey);

    // Generate the depth mask for this layout
    console.log(`[Background] Generating depth mask for ${templateKey}...`);
    const maskBuffer = generateMask(templateKey, format);

    // Enhance prompt with template-specific hints
    const enhancedPrompt = template.promptHint
      ? `${prompt}, ${template.promptHint}`
      : prompt;

    console.log(`[Background] ControlNet enhanced prompt: ${enhancedPrompt.slice(0, 120)}...`);

    // Generate with ControlNet
    const result = await generateWithMaskBuffer({
      prompt: enhancedPrompt,
      maskBuffer,
      width: canvas.width,
      height: canvas.height,
      conditioningScale: 1.2, // Moderate control strength
      format,
    });

    // Validate response
    const images = result.images;
    if (!images || images.length === 0) {
      throw new Error("No images returned from ControlNet generation");
    }

    const backgroundUrl = images[0].url;
    console.log(`[Background] ControlNet generated: ${backgroundUrl}`);

    return {
      background: {
        url: backgroundUrl,
        prompt: enhancedPrompt,
        lighting_direction: creativeDirection.lighting_direction,
        color_mood: creativeDirection.color_approach?.background_mood,
        density: brandKit.visual_profile?.density || "moderate",
        controlnet: true,
        template: templateKey,
      },
    };
  } catch (error) {
    console.error("[Background] ControlNet generation failed:", error.message);
    console.log("[Background] Falling back to standard Flux Pro generation...");

    // Fallback to standard generation
    return generateStandardBackground(context, prompt);
  }
}

/**
 * Generate background using standard Flux Pro (no ControlNet)
 * @param {Object} context - Pipeline context
 * @param {string} prompt - Generation prompt
 * @returns {Promise<Object>} Background data
 */
async function generateStandardBackground(context, prompt) {
  const { canvas, creativeDirection, brandKit } = context;

  try {
    const fal = getFalClient();

    // Determine aspect ratio from canvas
    const aspectRatio = getAspectRatio(canvas);

    // Generate with Flux for better quality (MED-3: with timeout wrapper)
    const result = await subscribeWithTimeout(
      fal,
      "fal-ai/flux-pro/v1.1",
      {
        input: {
          prompt,
          num_images: 1,
          image_size: {
            width: canvas.width,
            height: canvas.height,
          },
          num_inference_steps: 28,
          guidance_scale: 3.5,
          output_format: "png",
          safety_tolerance: 5,
        },
        logs: true,
      },
      { operation: "Background generation" }
    );

    // Validate FAL response
    const images = validateFalResponse(result, "background");
    const backgroundUrl = images[0].url;
    console.log(`[Background] Generated: ${backgroundUrl}`);

    return {
      background: {
        url: backgroundUrl,
        prompt,
        lighting_direction: creativeDirection.lighting_direction,
        color_mood: creativeDirection.color_approach?.background_mood,
        density: brandKit.visual_profile?.density || "moderate",
        controlnet: false,
      },
    };
  } catch (error) {
    console.error("[Background] Generation failed:", error.message);

    // Return fallback - solid color background
    return {
      background: {
        url: null,
        fallback: true,
        color: brandKit.colors?.[0] || "#f5f5f5",
        error: error.message,
      },
    };
  }
}

/**
 * Get aspect ratio string from canvas dimensions
 */
function getAspectRatio(canvas) {
  const ratio = canvas.width / canvas.height;

  if (Math.abs(ratio - 1) < 0.1) return "1:1";
  if (ratio > 1) return "16:9";
  return "9:16";
}

/**
 * Generate multiple background options for selection
 * @param {Object} context - Pipeline context
 * @param {number} count - Number of options to generate
 * @returns {Promise<Object>} Multiple background options
 */
export async function generateBackgroundOptions(context, count = 3) {
  const { canvas } = context;

  console.log(`[Background] Generating ${count} options...`);

  const prompts = [
    buildBackgroundPrompt(context),
    buildBackgroundPrompt({ ...context, creativeDirection: { ...context.creativeDirection, color_approach: { background_mood: "warm" } } }),
    buildBackgroundPrompt({ ...context, creativeDirection: { ...context.creativeDirection, color_approach: { background_mood: "cool" } } }),
  ].slice(0, count);

  try {
    const fal = getFalClient();

    // MED-3: Generate options with timeout wrapper
    const results = await Promise.all(
      prompts.map((prompt, i) =>
        subscribeWithTimeout(
          fal,
          "fal-ai/flux-pro/v1.1",
          {
            input: {
              prompt,
              num_images: 1,
              image_size: {
                width: canvas.width,
                height: canvas.height,
              },
              num_inference_steps: 28,
              guidance_scale: 3.5,
              output_format: "png",
            },
            logs: false,
          },
          { operation: `Background option ${i + 1}` }
        )
      )
    );

    const backgrounds = results.map((result, i) => {
      try {
        const images = validateFalResponse(result, `background option ${i + 1}`);
        return {
          url: images[0].url,
          prompt: prompts[i],
        };
      } catch (e) {
        console.warn(`[Background] Option ${i + 1} failed:`, e.message);
        return null;
      }
    }).filter(Boolean);

    console.log(`[Background] Generated ${backgrounds.length} options`);

    return { backgroundOptions: backgrounds };
  } catch (error) {
    console.error("[Background] Options generation failed:", error.message);
    return { backgroundOptions: [] };
  }
}
