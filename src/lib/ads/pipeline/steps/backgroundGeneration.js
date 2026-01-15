/**
 * Step 6: Background Generation
 *
 * Generates a living, textured background using Fal/Flux.
 * NOT flat gradients - subtle texture, light rays, color variation.
 *
 * Key principles:
 * - Match brand colors as guidance
 * - Photography mood from visual profile
 * - Lighting direction from creative direction
 * - Professional advertising feel
 *
 * NEW: ControlNet Integration
 * - Uses depth masks for layout-aware generation
 * - Text zones get flat/simple backgrounds (easier to read text)
 * - Hero zones get detailed/complex backgrounds (visual interest)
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
 * @param {Object} layout - Layout from layout design step
 * @returns {string|null} Template key or null if no match
 */
function selectTemplateFromLayout(layout) {
  if (!layout) return null;

  // BUG-6: Validate layout position values with defaults
  // This prevents undefined comparisons when layout data is incomplete
  const headline = { x: 0.5, y: 0.5, ...(layout.headline || {}) };
  const product = { x: 0.5, y: 0.5, ...(layout.product || {}) };

  // Text at top, product at bottom
  if (headline.y < 0.3 && product.y > 0.4) {
    return "text-top-hero-bottom";
  }

  // Text at bottom, product at top
  if (headline.y > 0.5 && product.y < 0.4) {
    return "text-bottom-hero-top";
  }

  // Text on left side
  if (headline.x < 0.35 && product.x > 0.5) {
    return "text-left-hero-right";
  }

  // Text behind product (overlay style)
  if (layout.text_behind_product) {
    return "bold-overlay";
  }

  // Full bleed immersive
  if (layout.immersive || layout.full_bleed) {
    return "full-bleed";
  }

  // Centered minimal for clean layouts
  if (headline.x > 0.35 && headline.x < 0.65 && headline.y > 0.3 && headline.y < 0.6) {
    return "centered-minimal";
  }

  // Default to text-top-hero-bottom as most common layout
  return "text-top-hero-bottom";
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
 * Background style templates based on brand energy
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
 * Build a background generation prompt
 */
function buildBackgroundPrompt(context) {
  const { creativeDirection, analysis, brandKit } = context;

  const density = brandKit.visual_profile?.density || "moderate";
  const styleTemplate = BACKGROUND_STYLES[density] || BACKGROUND_STYLES.moderate;

  const lightingDir = creativeDirection.lighting_direction || "top-left";
  const lightingDesc = LIGHTING_DIRECTIONS[lightingDir] || LIGHTING_DIRECTIONS["top-left"];

  const colorMood = creativeDirection.color_approach?.background_mood || "neutral";
  const colorDesc = COLOR_MOODS[colorMood] || COLOR_MOODS.neutral;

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

  // Build the prompt with stronger brand color requirements
  const prompt = [
    `Abstract advertising background for ${industry} brand`,
    styleTemplate.texture,
    styleTemplate.lighting,
    lightingDesc,
    colorGuidance,
    styleTemplate.detail,
    "professional advertising quality",
    "no text, no logos, no products, no people",
    "subtle depth and dimension",
    "8k, high quality, commercial photography style",
  ].join(", ");

  return prompt;
}

/**
 * Generate background image with optional ControlNet layout awareness
 * @param {Object} context - Pipeline context
 * @returns {Promise<Object>} Background data
 */
export async function generateBackground(context) {
  const { canvas, creativeDirection, brandKit, layout } = context;

  console.log("[Background] Generating living background...");

  const prompt = buildBackgroundPrompt(context);
  console.log(`[Background] Prompt: ${prompt.slice(0, 100)}...`);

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
