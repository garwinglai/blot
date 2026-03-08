import { getFalClient } from "./client";

/**
 * Convert a data URL to a Blob
 * @param {string} dataUrl - The data URL to convert
 * @returns {Blob} The blob
 */
function dataUrlToBlob(dataUrl) {
  const parts = dataUrl.split(",");
  const contentType = parts[0].split(":")[1].split(";")[0];
  const raw = atob(parts[1]);
  const rawLength = raw.length;
  const uInt8Array = new Uint8Array(rawLength);

  for (let i = 0; i < rawLength; ++i) {
    uInt8Array[i] = raw.charCodeAt(i);
  }

  return new Blob([uInt8Array], { type: contentType });
}

/**
 * Upload an image to fal.ai storage from a URL or data URL
 * This ensures the image is accessible by fal.ai's servers
 * @param {string} imageUrl - The URL or data URL of the image to upload
 * @returns {Promise<string>} The fal.ai storage URL
 */
export async function uploadImageToFal(imageUrl) {
  const fal = getFalClient();

  let blob;

  // Check if it's a data URL
  if (imageUrl.startsWith("data:")) {
    blob = dataUrlToBlob(imageUrl);
  } else {
    // Fetch the image from the source URL (retry once for transient failures)
    let response;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await fetch(imageUrl);
        break;
      } catch (err) {
        console.warn(`[uploadImageToFal] Attempt ${attempt + 1} failed for URL: ${imageUrl.slice(0, 120)}...`);
        console.warn(`[uploadImageToFal] Error: ${err.message}`, err.cause || "");
        if (attempt === 1) {
          throw new Error(`Failed to fetch image for upload: ${err.message}`);
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    if (!response.ok) {
      throw new Error(`Failed to fetch image: ${response.status}`);
    }
    blob = await response.blob();
  }

  // Upload to fal.ai storage
  const falUrl = await fal.storage.upload(blob);

  return falUrl;
}

/**
 * Upload multiple images to fal.ai storage
 * @param {string[]} imageUrls - Array of image URLs to upload
 * @returns {Promise<string[]>} Array of fal.ai storage URLs
 */
export async function uploadImagesToFal(imageUrls) {
  const uploadPromises = imageUrls.map((url) => uploadImageToFal(url));
  return Promise.all(uploadPromises);
}

/**
 * Image size options for ad generation
 */
export const IMAGE_SIZES = {
  square:      { label: "Square (1:1)",     value: "1:1",    width: 1024, height: 1024 },
  portrait_4x5:{ label: "Portrait (4:5)",   value: "4:5",    width: 1024, height: 1280 },
  story:       { label: "Story (9:16)",     value: "9:16",   width: 1080, height: 1920 },
  landscape:   { label: "Landscape (16:9)", value: "16:9",   width: 1920, height: 1080 },
};

/**
 * Fal model endpoints mapped by model key.
 * "style" values map to these when auto-routing.
 */
const FAL_MODELS = {
  "recraft-v3":     "fal-ai/recraft-v3",
  "flux-pro":       "fal-ai/flux-pro/v1.1",
  "nano-banana-pro": "fal-ai/nano-banana-pro",
};

/** Map AI-chosen style → best Fal model */
const STYLE_TO_MODEL = {
  photo:   "flux-pro",        // photorealistic: headshots, real estate, lifestyle, product
  design:  "recraft-v3",      // graphic design: Canva-style ads, text-heavy, logos, static
  concept: "nano-banana-pro", // quick concepts, brainstorming, iteration
};

/**
 * Resolve which Fal endpoint to use.
 * @param {string|null} userModel - Manual selection from dropdown (e.g. "recraft-v3") or "auto"/null
 * @param {string} style - AI-chosen style hint: "photo" | "design" | "concept"
 * @returns {{ key: string, endpoint: string }}
 */
function resolveImageModel(userModel, style) {
  // Manual selection takes priority
  if (userModel && userModel !== "auto" && FAL_MODELS[userModel]) {
    return { key: userModel, endpoint: FAL_MODELS[userModel] };
  }
  // Auto: route by style
  const key = STYLE_TO_MODEL[style] || "recraft-v3";
  return { key, endpoint: FAL_MODELS[key] };
}

/**
 * Generate an image using the appropriate Fal model.
 * @param {Object} options
 * @param {string} options.prompt - The image generation prompt
 * @param {string} options.imageSize - Size key from IMAGE_SIZES
 * @param {string} [options.style] - AI-chosen style: "photo" | "design" | "concept"
 * @param {string} [options.modelId] - Manual model override from user dropdown
 * @param {number} [options.numImages] - Number of images (default: 1)
 * @returns {Promise<Object>} Generation result with image URL and model used
 */
export async function generateImage({ prompt, imageSize = "square", style = "design", modelId = null, numImages = 1 }) {
  const fal = getFalClient();
  const sizeConfig = IMAGE_SIZES[imageSize] || IMAGE_SIZES.square;
  const { key, endpoint } = resolveImageModel(modelId, style);

  console.log(`[generateImage] model=${key} endpoint=${endpoint} style=${style}`);

  // Recraft v3 uses a different input schema
  const isRecraft = endpoint.includes("recraft");
  const input = isRecraft
    ? {
        prompt,
        image_size: { width: sizeConfig.width, height: sizeConfig.height },
        output_format: "png",
      }
    : {
        prompt,
        num_images: numImages,
        aspect_ratio: sizeConfig.value,
        resolution: "1K",
        output_format: "png",
      };

  const result = await fal.subscribe(endpoint, { input, logs: true });

  // Debug: log raw Fal response structure
  const resultKeys = Object.keys(result || {});
  const dataKeys = result.data ? Object.keys(result.data) : [];
  console.log(`[generateImage] response keys: ${resultKeys.join(", ")} | data keys: ${dataKeys.join(", ")}`);

  const images = result.data?.images || result.images;
  console.log(`[generateImage] images found: ${images?.length || 0}, first url: ${images?.[0]?.url?.slice(0, 80) || "none"}`);

  return { images, requestId: result.requestId, modelUsed: key };
}

/**
 * Generate an ad image with reference images using nano-banana-pro/edit
 * Reference images are uploaded to fal.ai storage first to ensure accessibility
 * @param {Object} options
 * @param {string} options.prompt - The image generation prompt
 * @param {string[]} options.imageUrls - Array of reference image URLs
 * @param {string} options.imageSize - Size key from IMAGE_SIZES
 * @returns {Promise<Object>} Generation result with image URL
 */
export async function generateWithReferences({
  prompt,
  imageUrls = [],
  imageSize = "landscape",
}) {
  const fal = getFalClient();

  // Get aspect ratio from IMAGE_SIZES, default to 1:1
  const sizeConfig = IMAGE_SIZES[imageSize] || IMAGE_SIZES.square;

  // If no reference images, use standard generation
  if (imageUrls.length === 0) {
    return generateImage({ prompt, imageSize });
  }

  // Upload images to fal.ai storage first to ensure they're accessible
  console.log("Uploading reference images to fal.ai storage...");
  const falImageUrls = await uploadImagesToFal(imageUrls);
  console.log("Uploaded to fal.ai:", falImageUrls);

  // Use nano-banana-pro/edit for image-to-image with references
  const result = await fal.subscribe("fal-ai/nano-banana-pro/edit", {
    input: {
      prompt,
      image_urls: falImageUrls,
      num_images: 1,
      aspect_ratio: sizeConfig.value,
      resolution: "1K",
      output_format: "png",
    },
    logs: true,
  });

  // Handle both response structures
  const images = result.data?.images || result.images;

  return {
    images,
    requestId: result.requestId,
    hasReferences: true,
  };
}
