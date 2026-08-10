/**
 * Fetch a remote image URL and persist it into the assets library.
 *
 * Shared by the two paths that turn an ephemeral generated image into a durable,
 * referenceable asset:
 *   - /api/assets/save-generated  (chat "Save to library" / "Use this creative")
 *   - /api/cohort-drafts/[planId]/use-creative  (the 4:5 / 9:16 variants)
 *
 * Steps: fetch the binary → validate MIME + size → upload into Storage under the
 * user's prefix → sign a long-lived URL → insert an `assets` row (with pixel
 * dimensions when known). Returns the asset row plus the signed `url`.
 *
 * On any failure it cleans up the uploaded object (when reached) and throws an
 * Error with a `.status` the route can surface. Envelope bookkeeping (marking a
 * chat message's generated_images entry saved) stays in the caller — this helper
 * only owns Storage + the assets row.
 */

import { sanitizeFilename, getUniqueFilename } from "@/lib/utils/filename";

const MAX_FETCH_BYTES = 15 * 1024 * 1024; // 15MB — matches upload limit + headroom
const SIGNED_URL_TTL_SECONDS = 31536000; // 1 year

const ALLOWED_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
]);

function inferExtension(mimeType) {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/gif") return "gif";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
}

function defaultFilename(derivationType, ext) {
  const prefix = derivationType || "generated";
  return `${prefix}_${Date.now()}.${ext}`;
}

function fail(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/**
 * @param {Object} args
 * @param {Object} args.supabase - authed Supabase client
 * @param {string} args.userId
 * @param {string} args.url - http(s) source image URL
 * @param {string} [args.derivationType]
 * @param {string|null} [args.fileName]
 * @param {string|null} [args.assetCategory]
 * @param {string|null} [args.generationPrompt] - the EXACT instruction the image
 *        model was given, surfaced wherever this image is previewed
 * @param {string|null} [args.generationSourceAssetId] - for an edited image, the
 *        asset it was edited from
 * @returns {Promise<Object>} the inserted asset row + `url` (signed)
 */
export async function saveImageUrlToAssets({
  supabase,
  userId,
  url,
  derivationType = "generated",
  fileName = null,
  assetCategory = null,
  generationPrompt = null,
  generationSourceAssetId = null,
  // Binds the saved image to a catalog product. `products` has no image column,
  // so this join is the ONLY thing that makes an image resolvable as "the photo
  // for product X" (see resolveProductImages). Without it a manufactured product
  // seed lands in the library as a loose image and every generation path still
  // reports the product as having none.
  productId = null,
  description = null,
}) {
  if (!supabase || !userId) throw fail("Missing auth context", 401);
  if (!url || typeof url !== "string" || !/^https?:\/\//.test(url)) {
    throw fail("Invalid url", 400);
  }

  // ── Fetch the image from the source URL
  const fetchRes = await fetch(url);
  if (!fetchRes.ok) throw fail(`Source fetch failed: ${fetchRes.status}`, 502);

  const mimeType = fetchRes.headers.get("content-type")?.split(";")[0] || "image/jpeg";
  if (!ALLOWED_MIMES.has(mimeType)) throw fail(`Unsupported mime type: ${mimeType}`, 415);

  const contentLengthHeader = Number(fetchRes.headers.get("content-length") || "0");
  if (contentLengthHeader > MAX_FETCH_BYTES) {
    throw fail(`Source image exceeds ${MAX_FETCH_BYTES} bytes`, 413);
  }

  const arrayBuffer = await fetchRes.arrayBuffer();
  if (arrayBuffer.byteLength > MAX_FETCH_BYTES) {
    throw fail(`Source image exceeds ${MAX_FETCH_BYTES} bytes (post-fetch)`, 413);
  }
  const buffer = Buffer.from(arrayBuffer);

  // ── Upload to Storage
  const ext = inferExtension(mimeType);
  const desired = fileName ? sanitizeFilename(fileName) : defaultFilename(derivationType, ext);
  const { filename: uniqueName } = await getUniqueFilename(supabase, userId, desired);
  const storagePath = `${userId}/${Date.now()}_${uniqueName}`;

  const { error: uploadErr } = await supabase.storage
    .from("assets")
    .upload(storagePath, buffer, { contentType: mimeType, upsert: false });
  if (uploadErr) throw fail("Storage upload failed", 500);

  const { data: signedUrlData, error: signErr } = await supabase.storage
    .from("assets")
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
  if (signErr) {
    await supabase.storage.from("assets").remove([storagePath]);
    throw fail("Failed to sign URL", 500);
  }

  // ── Insert assets row. NOTE: pixel dimensions are intentionally NOT stored —
  // the assets table has no original_width/original_height columns, and nothing
  // reads them (aspectRatioLabel has no callers). Passing them made the insert
  // fail, which silently broke multi-ratio variant generation.
  const { data: asset, error: insertErr } = await supabase
    .from("assets")
    .insert({
      user_id: userId,
      file_name: uniqueName,
      file_type: "image",
      file_size: buffer.byteLength,
      storage_path: storagePath,
      mime_type: mimeType,
      source_url: signedUrlData.signedUrl,
      description: description || (derivationType ? `AI-generated (${derivationType})` : "AI-generated"),
      ...(assetCategory && { asset_category: assetCategory }),
      ...(generationPrompt ? { generation_prompt: generationPrompt } : {}),
      ...(generationSourceAssetId ? { generation_source_asset_id: generationSourceAssetId } : {}),
      ...(productId ? { product_id: productId, sort_order: 0 } : {}),
    })
    .select()
    .single();

  if (insertErr) {
    await supabase.storage.from("assets").remove([storagePath]);
    throw fail("Failed to save asset row", 500);
  }

  return { ...asset, url: signedUrlData.signedUrl };
}
