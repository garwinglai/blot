/**
 * Inpainting for Ad Edits
 *
 * Allows users to select regions and describe changes.
 * Uses Fal.ai inpainting to modify specific areas.
 */

import { getFalClient } from "@/services/fal/client";
import sharp from "sharp";

/**
 * Inpainting models available
 */
const INPAINT_MODELS = {
  flux: "fal-ai/flux-pro/v1.1/inpaint",
  sdxl: "fal-ai/inpaint",
};

/**
 * Inpaint a region of an ad
 *
 * @param {Buffer} imageBuffer - Original composite image
 * @param {Buffer} maskBuffer - Binary mask (white = edit region)
 * @param {string} prompt - What to generate in the masked region
 * @param {Object} options - Additional options
 * @returns {Promise<Object>} Inpainted result
 */
export async function inpaintRegion(imageBuffer, maskBuffer, prompt, options = {}) {
  const {
    model = "flux",
    strength = 0.85, // How much to change (0-1)
    guidanceScale = 7.5,
    context = {}, // Brand context for style consistency
  } = options;

  console.log(`[Inpaint] Starting inpaint with model: ${model}`);
  console.log(`[Inpaint] Prompt: ${prompt}`);

  try {
    // Convert buffers to base64 data URLs
    const imageBase64 = `data:image/png;base64,${imageBuffer.toString("base64")}`;
    const maskBase64 = `data:image/png;base64,${maskBuffer.toString("base64")}`;

    // Build enhanced prompt with brand context
    const enhancedPrompt = buildEnhancedPrompt(prompt, context);

    // Run inpainting
    const fal = getFalClient();
    const result = await fal.subscribe(INPAINT_MODELS[model] || INPAINT_MODELS.flux, {
      input: {
        image_url: imageBase64,
        mask_url: maskBase64,
        prompt: enhancedPrompt,
        strength,
        guidance_scale: guidanceScale,
        num_inference_steps: 30,
        output_format: "png",
      },
      logs: true,
      onQueueUpdate: (update) => {
        if (update.status === "IN_QUEUE") {
          console.log(`[Inpaint] Queue position: ${update.queue_position}`);
        }
      },
    });

    if (!result?.images?.[0]?.url) {
      throw new Error("No image in inpaint response");
    }

    // Fetch the result image
    const response = await fetch(result.images[0].url);
    const resultBuffer = Buffer.from(await response.arrayBuffer());

    console.log("[Inpaint] Complete");

    return {
      success: true,
      buffer: resultBuffer,
      url: result.images[0].url,
      model,
      prompt: enhancedPrompt,
    };
  } catch (error) {
    console.error("[Inpaint] Failed:", error.message);
    throw error;
  }
}

/**
 * Create mask from selection coordinates
 *
 * @param {Object} selection - Selection bounds
 * @param {number} selection.x - Left edge (0-1 normalized)
 * @param {number} selection.y - Top edge (0-1 normalized)
 * @param {number} selection.width - Width (0-1 normalized)
 * @param {number} selection.height - Height (0-1 normalized)
 * @param {number} canvasWidth - Canvas width in pixels
 * @param {number} canvasHeight - Canvas height in pixels
 * @param {Object} options - Mask options
 * @returns {Promise<Buffer>} Mask buffer
 */
export async function createMaskFromSelection(selection, canvasWidth, canvasHeight, options = {}) {
  const {
    feather = 10, // Edge softness in pixels
    shape = "rectangle", // "rectangle" | "ellipse"
  } = options;

  // Convert normalized coordinates to pixels
  const x = Math.round(selection.x * canvasWidth);
  const y = Math.round(selection.y * canvasHeight);
  const width = Math.round(selection.width * canvasWidth);
  const height = Math.round(selection.height * canvasHeight);

  try {
    if (shape === "ellipse") {
      return createEllipseMask(x, y, width, height, canvasWidth, canvasHeight, feather);
    }

    // Create rectangle mask
    const maskBuffer = await sharp({
      create: {
        width: canvasWidth,
        height: canvasHeight,
        channels: 1,
        background: { r: 0 }, // Black background (no edit)
      },
    })
      .composite([
        {
          input: await sharp({
            create: {
              width: width + feather * 2,
              height: height + feather * 2,
              channels: 1,
              background: { r: 255 }, // White (edit region)
            },
          })
            .blur(feather > 0 ? feather : 0.3)
            .toBuffer(),
          top: Math.max(0, y - feather),
          left: Math.max(0, x - feather),
        },
      ])
      .png()
      .toBuffer();

    return maskBuffer;
  } catch (error) {
    console.error("[Inpaint] Mask creation failed:", error.message);
    throw error;
  }
}

/**
 * Create ellipse mask
 */
async function createEllipseMask(x, y, width, height, canvasWidth, canvasHeight, feather) {
  // Create ellipse using SVG
  const cx = x + width / 2;
  const cy = y + height / 2;
  const rx = width / 2;
  const ry = height / 2;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasWidth}" height="${canvasHeight}">
    <defs>
      <filter id="blur">
        <feGaussianBlur stdDeviation="${feather / 2}" />
      </filter>
    </defs>
    <rect width="100%" height="100%" fill="black"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="white" filter="url(#blur)"/>
  </svg>`;

  const maskBuffer = await sharp(Buffer.from(svg))
    .png()
    .toBuffer();

  return maskBuffer;
}

/**
 * Create mask from brush strokes
 *
 * @param {Object[]} strokes - Array of stroke data
 * @param {number} canvasWidth - Canvas width
 * @param {number} canvasHeight - Canvas height
 * @returns {Promise<Buffer>} Mask buffer
 */
export async function createMaskFromStrokes(strokes, canvasWidth, canvasHeight) {
  // Build SVG path from strokes
  let pathD = "";

  for (const stroke of strokes) {
    const { points, brushSize = 20 } = stroke;

    if (points.length === 0) continue;

    // Convert normalized points to pixels
    const pixelPoints = points.map((p) => ({
      x: p.x * canvasWidth,
      y: p.y * canvasHeight,
    }));

    // Create stroke path
    pathD += `M ${pixelPoints[0].x} ${pixelPoints[0].y} `;
    for (let i = 1; i < pixelPoints.length; i++) {
      pathD += `L ${pixelPoints[i].x} ${pixelPoints[i].y} `;
    }
  }

  if (!pathD) {
    // Empty mask if no strokes
    return sharp({
      create: {
        width: canvasWidth,
        height: canvasHeight,
        channels: 1,
        background: { r: 0 },
      },
    })
      .png()
      .toBuffer();
  }

  const strokeWidth = strokes[0]?.brushSize || 20;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasWidth}" height="${canvasHeight}">
    <rect width="100%" height="100%" fill="black"/>
    <path d="${pathD}" stroke="white" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  </svg>`;

  const maskBuffer = await sharp(Buffer.from(svg))
    .blur(strokeWidth / 4)
    .png()
    .toBuffer();

  return maskBuffer;
}

/**
 * Build enhanced prompt with brand context
 */
function buildEnhancedPrompt(basePrompt, context) {
  const { brandKit, creativeDirection } = context;

  let enhanced = basePrompt;

  // Add style context
  if (creativeDirection?.photography_mood) {
    enhanced += `, ${creativeDirection.photography_mood} style`;
  }

  // Add color context
  if (brandKit?.colors?.length > 0) {
    const primaryColor = brandKit.colors.find((c) => c.role === "primary");
    if (primaryColor?.name) {
      enhanced += `, ${primaryColor.name} color accents`;
    }
  }

  // Add quality markers
  enhanced += ", high quality, professional photography, cohesive lighting";

  return enhanced;
}

/**
 * Get inpainting suggestions based on selection
 */
export function getInpaintSuggestions(selection, context) {
  const { layout, elements } = context;

  const suggestions = [];

  // Check what's in the selected region
  const selectionBounds = {
    left: selection.x,
    right: selection.x + selection.width,
    top: selection.y,
    bottom: selection.y + selection.height,
  };

  // Suggest based on typical ad regions
  if (selectionBounds.top < 0.3) {
    suggestions.push("Add floating elements");
    suggestions.push("Add subtle texture");
  }

  if (selectionBounds.bottom > 0.7) {
    suggestions.push("Add ground shadow");
    suggestions.push("Add reflection");
  }

  if (selectionBounds.left < 0.2 || selectionBounds.right > 0.8) {
    suggestions.push("Add edge decoration");
    suggestions.push("Add depth blur");
  }

  // Generic suggestions
  suggestions.push("Remove unwanted elements");
  suggestions.push("Add brand-related props");
  suggestions.push("Enhance lighting");

  return suggestions.slice(0, 5);
}
