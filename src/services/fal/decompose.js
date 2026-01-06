import { getFalClient } from "./client";

/**
 * Decompose an image into separate layers using fal.ai
 * 1. Extract foreground with birefnet (subject with transparent bg)
 * 2. Inpaint background to fill where foreground was removed
 *
 * This creates non-overlapping layers that can be moved independently.
 */
export async function decomposeImage(imageUrl) {
  const fal = getFalClient();

  // Step 1: Use birefnet to get foreground with transparency
  console.log("Step 1: Extracting foreground...");
  const foregroundResult = await fal.subscribe("fal-ai/birefnet/v2", {
    input: {
      image_url: imageUrl,
      model: "General Use (Heavy)",
      operating_resolution: "1024x1024",
      output_format: "png",
    },
  });

  // Handle response structure
  const foregroundData = foregroundResult.data || foregroundResult;
  const foregroundImage = foregroundData.image;

  console.log("Foreground extracted:", foregroundImage?.url);

  // Step 2: Inpaint background - fill where foreground was
  // Use flux fill to remove the subject and create clean background
  console.log("Step 2: Inpainting background...");
  const inpaintResult = await fal.subscribe("fal-ai/flux-pro/v1/fill", {
    input: {
      image_url: imageUrl,
      mask_url: foregroundImage.url, // Foreground image acts as mask (transparent = keep, opaque = fill)
      prompt:
        "seamless background continuation, fill the empty area naturally matching surrounding environment, no people, no objects, clean background",
      output_format: "png",
    },
  });

  const inpaintData = inpaintResult.data || inpaintResult;
  const backgroundImage = inpaintData.images?.[0] || inpaintData.image;

  console.log("Background inpainted:", backgroundImage?.url);

  return {
    foreground: foregroundImage,
    background: backgroundImage,
    requestId: foregroundResult.requestId,
  };
}

/**
 * Remove background from a specific layer
 */
export async function removeBackground(imageUrl) {
  const fal = getFalClient();

  const result = await fal.subscribe("fal-ai/birefnet", {
    input: {
      image_url: imageUrl,
      model: "General Use (Light)",
      operating_resolution: "1024x1024",
      output_format: "png",
    },
  });

  return {
    image: result.data.image,
    requestId: result.requestId,
  };
}
