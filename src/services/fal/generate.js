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
    // Fetch the image from the source URL
    const response = await fetch(imageUrl);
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
 * Using aspect ratios supported by nano-banana-pro
 */
export const IMAGE_SIZES = {
  standard: { label: "Standard (1:1)", value: "1:1", width: 1024, height: 1024 },
  landscape: { label: "Landscape (4:3)", value: "4:3", width: 1024, height: 768 },
  portrait: { label: "Portrait (3:4)", value: "3:4", width: 768, height: 1024 },
};

/**
 * Generate an ad image using nano-banana-pro
 * Better at following instructions and avoiding unwanted text
 * @param {Object} options
 * @param {string} options.prompt - The image generation prompt
 * @param {string} options.imageSize - Size key from IMAGE_SIZES
 * @param {number} options.numImages - Number of images to generate (default: 1)
 * @returns {Promise<Object>} Generation result with image URL
 */
export async function generateImage({ prompt, imageSize = "landscape", numImages = 1 }) {
  const fal = getFalClient();

  // Get aspect ratio from IMAGE_SIZES, default to 4:3
  const sizeConfig = IMAGE_SIZES[imageSize] || IMAGE_SIZES.landscape;

  const result = await fal.subscribe("fal-ai/nano-banana-pro", {
    input: {
      prompt,
      num_images: numImages,
      aspect_ratio: sizeConfig.value,
      resolution: "1K",
      output_format: "png",
    },
    logs: true,
  });

  // Handle both response structures (result.data.images or result.images)
  const images = result.data?.images || result.images;

  return {
    images,
    requestId: result.requestId,
  };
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

  // Get aspect ratio from IMAGE_SIZES, default to 4:3
  const sizeConfig = IMAGE_SIZES[imageSize] || IMAGE_SIZES.landscape;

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
