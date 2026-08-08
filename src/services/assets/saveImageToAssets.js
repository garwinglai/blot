/**
 * Shared service for fetching an image URL and saving it to Supabase Storage + assets table.
 * Used by brand-kit import (scraped images) and Shopify hydration (product images).
 */

import { uploadThumbnail } from "./thumbnails";
import { sanitizeFilenameBase } from "@/lib/utils/filename";

const MIME_TO_EXT = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
  "image/x-icon": ".ico",
  "image/vnd.microsoft.icon": ".ico",
};

export function getImageExtension(url, contentType) {
  if (contentType && MIME_TO_EXT[contentType]) return MIME_TO_EXT[contentType];
  try {
    const ext = new URL(url).pathname.match(/\.(png|jpg|jpeg|gif|webp|svg|ico)$/i)?.[0];
    return ext?.toLowerCase() || ".png";
  } catch {
    return ".png";
  }
}

/**
 * Fetch an image (or accept a buffer), upload to Supabase Storage, and save metadata to assets table.
 * @param {object} params
 * @param {string} [params.imageUrl] - URL to fetch (skip if buffer provided)
 * @param {Buffer} [params.buffer] - Direct PNG/image buffer (for template-rendered ads)
 * @param {string} [params.contentType] - MIME type when using buffer (default "image/png")
 * @param {string} params.fileName - Base file name (without extension)
 * @param {string} params.userId
 * @param {object} params.supabase - Authenticated Supabase client
 * @param {string} params.category - Asset category (product, lifestyle, general, etc.)
 * @param {string|null} [params.description] - AI or product description
 * @param {string|null} [params.sourceUrl] - Original source URL for dedup
 * @param {string|null} [params.productId] - Link asset to a product (DB UUID)
 * @param {number} [params.sortOrder] - Image order within the product (0 = default)
 * @param {string|null} [params.generationPrompt] - The EXACT instruction sent to the
 *        image model. Surfaced to the user wherever this image is previewed, so an
 *        AI image is never an unexplained artifact. Null for uploads.
 * @param {string|null} [params.generationSourceAssetId] - For an EDITED image, the
 *        asset it was edited from (the prompt above is then the edit instruction).
 * @returns {Promise<{success: boolean, data: object|null, error: string|null}>}
 */
export async function saveImageToAssets({
  imageUrl, fileName, userId, supabase,
  category, description = null, sourceUrl = null, isLogo = false,
  buffer: inputBuffer = null, contentType: inputContentType = null,
  productId = null, sortOrder = 0,
  generationPrompt = null, generationSourceAssetId = null,
}) {
  try {
    // Support direct buffer input (for template-rendered ads)
    let buffer;
    let contentType;
    if (inputBuffer) {
      buffer = inputBuffer;
      contentType = inputContentType || "image/png";
    } else {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      let response;
      try {
        response = await fetch(imageUrl, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; Blot.dev/1.0)" },
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
      } catch (fetchError) {
        clearTimeout(timeoutId);
        console.error(`[Asset Save] Fetch error for ${imageUrl}:`, fetchError.message);
        return { success: false, data: null, error: fetchError.message };
      }

      if (!response.ok) {
        console.error(`[Asset Save] HTTP ${response.status} for ${imageUrl}`);
        return { success: false, data: null, error: `HTTP ${response.status}` };
      }

      contentType = response.headers.get("content-type");
      buffer = Buffer.from(await response.arrayBuffer());
    }

    if (buffer.length > 10 * 1024 * 1024) {
      console.warn(`[Asset Save] Too large: ${(buffer.length / 1024 / 1024).toFixed(2)}MB`);
      return { success: false, data: null, error: "Too large (>10MB)" };
    }
    if (buffer.length < 100) {
      console.warn(`[Asset Save] Too small: ${buffer.length} bytes`);
      return { success: false, data: null, error: "Too small (<100 bytes)" };
    }

    const ext = getImageExtension(imageUrl || "", contentType);
    // Every caller sources this name from outside — a Shopify product title, a
    // scraped page, a Meta ad headline. Supabase Storage rejects keys with
    // characters like "|" or "#", so the name is sanitized here rather than
    // trusting each caller to remember.
    const fullFileName = `${sanitizeFilenameBase(fileName)}${ext}`;
    const storagePath = `${userId}/${Date.now()}_${fullFileName}`;

    // Upload to Supabase storage (retry on transient socket errors)
    let uploadError;
    for (let attempt = 0; attempt < 3; attempt++) {
      const { error } = await supabase.storage
        .from("assets")
        .upload(storagePath, buffer, { contentType: contentType || "image/jpeg", upsert: attempt > 0 });
      uploadError = error;
      if (!uploadError) break;
      if (attempt < 2) {
        console.warn(`[Asset Save] Upload attempt ${attempt + 1} failed, retrying...`);
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }

    if (uploadError) {
      console.error("[Asset Save] Storage upload error:", uploadError);
      return { success: false, data: null, error: uploadError.message };
    }

    // Pre-generate a small thumbnail for fast grid rendering (best-effort).
    await uploadThumbnail({
      supabase,
      storagePath,
      sourceBuffer: buffer,
      mimeType: contentType,
    });

    // Generate signed URL (1 year)
    const { data: signedUrlData, error: urlError } = await supabase.storage
      .from("assets")
      .createSignedUrl(storagePath, 31536000);

    if (urlError) {
      console.error("[Asset Save] Signed URL error:", urlError);
      await supabase.storage.from("assets").remove([storagePath]);
      return { success: false, data: null, error: urlError.message };
    }

    // Resolution score: simplified quality metric based on file size
    const fileSizeMB = buffer.length / (1024 * 1024);
    const resolution_score = Math.min(100, Math.round((fileSizeMB / 5) * 100));

    const { data: asset, error: dbError } = await supabase
      .from("assets")
      .insert({
        user_id: userId,
        file_name: fullFileName,
        file_type: "image",
        file_size: buffer.length,
        storage_path: storagePath,
        mime_type: contentType || "image/jpeg",
        is_logo: isLogo,
        asset_category: category,
        source_url: sourceUrl || imageUrl || null,
        description,
        resolution_score,
        // Only stamped when the caller actually generated this image — an upload
        // has no prompt, and writing an empty string would render a blank
        // "Prompt" section on every preview.
        ...(generationPrompt ? { generation_prompt: generationPrompt } : {}),
        ...(generationSourceAssetId ? { generation_source_asset_id: generationSourceAssetId } : {}),
        ...(productId ? { product_id: productId, sort_order: sortOrder } : {}),
      })
      .select()
      .single();

    if (dbError) {
      console.error("[Asset Save] Database insert error:", dbError);
      await supabase.storage.from("assets").remove([storagePath]);
      return { success: false, data: null, error: dbError.message };
    }

    return {
      success: true,
      data: {
        id: asset.id,
        file_name: fullFileName,
        url: signedUrlData.signedUrl,
        category,
        description,
      },
      error: null,
    };
  } catch (error) {
    console.error("[Asset Save] Unexpected error:", error.message);
    return { success: false, data: null, error: error.message };
  }
}
