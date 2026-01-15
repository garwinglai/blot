/**
 * ControlNet Image Generation
 * Uses FLUX.1 [dev] Control LoRA Depth for layout-controlled ad backgrounds
 */

import { getFalClient } from "./client.js";
import { uploadImageToFal } from "./generate.js";

// Map format to fal.ai image size enum
const FORMAT_TO_IMAGE_SIZE = {
  square: "square",
  portrait: "portrait_4_3",
  wide: "landscape_16_9",
};

/**
 * Generate an ad background with depth control
 * Black areas in mask = flat/simple (for text overlay)
 * White areas in mask = detailed/complex (hero visuals)
 *
 * @param {Object} options
 * @param {string} options.prompt - The image generation prompt
 * @param {string} options.maskUrl - URL or data URL of the depth control image
 * @param {number} options.width - Image width (for reference)
 * @param {number} options.height - Image height (for reference)
 * @param {number} options.conditioningScale - Control strength (0.0-2.0, default 1.0)
 * @param {string} options.format - Format key (square, portrait, wide)
 * @returns {Promise<Object>} Generation result with image URL
 */
export async function generateWithControlNet({
  prompt,
  maskUrl,
  width = 1024,
  height = 1024,
  conditioningScale = 1.0,
  format = "square",
}) {
  const fal = getFalClient();

  // Upload mask to fal.ai storage if it's a data URL or external URL
  console.log("[ControlNet] Uploading depth control image to fal.ai storage...");
  const falMaskUrl = await uploadImageToFal(maskUrl);
  console.log("[ControlNet] Image uploaded:", falMaskUrl);

  // Determine image size from format
  const imageSize = FORMAT_TO_IMAGE_SIZE[format] || "square";
  console.log("[ControlNet] Generating with FLUX.1 [dev] Control LoRA Depth...");
  console.log("[ControlNet] Image size:", imageSize);
  console.log("[ControlNet] Control strength:", conditioningScale);

  const result = await fal.subscribe("fal-ai/flux-control-lora-depth", {
    input: {
      prompt,
      control_lora_image_url: falMaskUrl,
      control_lora_strength: conditioningScale,
      image_size: imageSize,
      guidance_scale: 3.5,
      num_inference_steps: 28,
      output_format: "png",
      num_images: 1,
      preprocess_depth: false, // Our mask is already a depth map
    },
    logs: true,
  });

  // Handle response structure
  const images = result.data?.images || result.images;

  if (!images || images.length === 0) {
    throw new Error("No images returned from FLUX Control LoRA Depth generation");
  }

  console.log("[ControlNet] Generation complete:", images[0].url);

  return {
    images,
    requestId: result.requestId,
    maskUrl: falMaskUrl,
  };
}

/**
 * Generate with ControlNet using pre-generated mask buffer
 * Converts buffer to data URL before uploading
 *
 * @param {Object} options
 * @param {string} options.prompt - The image generation prompt
 * @param {Buffer} options.maskBuffer - PNG buffer of the grayscale depth map
 * @param {number} options.width - Image width
 * @param {number} options.height - Image height
 * @param {number} options.conditioningScale - Control strength (0.0-2.0)
 * @param {string} options.format - Format key (square, portrait, wide)
 * @returns {Promise<Object>} Generation result
 */
export async function generateWithMaskBuffer({
  prompt,
  maskBuffer,
  width = 1024,
  height = 1024,
  conditioningScale = 1.0,
  format = "square",
}) {
  // Convert buffer to data URL
  const maskDataUrl = `data:image/png;base64,${maskBuffer.toString("base64")}`;

  return generateWithControlNet({
    prompt,
    maskUrl: maskDataUrl,
    width,
    height,
    conditioningScale,
    format,
  });
}

/**
 * Retry wrapper for ControlNet generation
 * Retries once on failure before throwing
 */
export async function generateWithControlNetRetry(options, maxRetries = 1) {
  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      if (attempt > 0) {
        console.log(`[ControlNet] Retry attempt ${attempt}...`);
      }
      return await generateWithControlNet(options);
    } catch (error) {
      lastError = error;
      console.error(`[ControlNet] Attempt ${attempt} failed:`, error.message);

      if (attempt < maxRetries) {
        // Wait before retry
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }
  }

  throw lastError;
}
