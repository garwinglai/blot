import { getFalClient } from "./client";

/**
 * Edit a layer using AI inpainting
 * Uses Flux Pro Fill for high-quality inpainting
 * Note: mask must match dimensions of input image
 */
export async function editLayer({ imageUrl, maskUrl, prompt }) {
  const fal = getFalClient();

  console.log("Calling fal-ai/flux-pro/v1/fill with:", {
    image_url: imageUrl,
    mask_url: maskUrl,
    prompt,
  });

  try {
    const result = await fal.subscribe("fal-ai/flux-pro/v1/fill", {
      input: {
        image_url: imageUrl,
        mask_url: maskUrl,
        prompt,
        output_format: "png",
      },
    });

    return {
      image: result.data.images[0],
      requestId: result.requestId,
    };
  } catch (err) {
    // Log full error details
    console.error("fal.ai error details:", {
      status: err.status,
      body: err.body,
      message: err.message,
    });
    throw err;
  }
}

/**
 * Edit an image without a mask (style transfer, modifications)
 * Uses Flux Pro with image-to-image
 */
export async function editImage({ imageUrl, prompt, strength = 0.75 }) {
  const fal = getFalClient();

  const result = await fal.subscribe("fal-ai/flux-pro/v1/redux", {
    input: {
      image_url: imageUrl,
      prompt,
      strength,
      output_format: "png",
    },
  });

  return {
    image: result.data.images[0],
    requestId: result.requestId,
  };
}

/**
 * Expand/outpaint an image
 */
export async function expandImage({
  imageUrl,
  prompt,
  direction = "all",
  pixels = 256,
}) {
  const fal = getFalClient();

  // Calculate padding based on direction
  const padding = {
    left: direction === "all" || direction === "left" ? pixels : 0,
    right: direction === "all" || direction === "right" ? pixels : 0,
    top: direction === "all" || direction === "top" ? pixels : 0,
    bottom: direction === "all" || direction === "bottom" ? pixels : 0,
  };

  const result = await fal.subscribe("fal-ai/flux-pro/v1/fill", {
    input: {
      image_url: imageUrl,
      prompt,
      outpaint: padding,
      output_format: "png",
    },
  });

  return {
    image: result.data.images[0],
    requestId: result.requestId,
  };
}
