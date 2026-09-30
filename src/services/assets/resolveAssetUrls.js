/**
 * Resolve asset_id[] → signed URL + media type from the assets table.
 *
 * Both buckets are PRIVATE (storage.buckets.public = false), so they must be
 * served via signed URLs — exactly like resolveProductImages and the cohort→Meta
 * bridge (createSignedUrls). getPublicUrl on a private bucket returns a URL that
 * 404s with "Bucket not found", which silently broke every consumer: the creative
 * seed images couldn't be downloaded by Fal (image gen failed) and the vision
 * describe pass couldn't read them.
 *
 * BUCKET SPLIT: images live in `assets`, videos in `videos` (see api/assets/route
 * + video-finalize). Signing a video's path against `assets` fails per-item, so a
 * video used to resolve to NO url at all — the ad then silently vanished from the
 * Meta push instead of erroring. Group by file_type and sign against each bucket.
 *
 * MEDIA TYPE: resolveAssetMedia carries mime_type/file_type through so callers can
 * branch on video-vs-image. Without it the signal dies here and a video flows into
 * image-only paths (the vision read, the /adimages upload). resolveAssetUrls is
 * the id→url view for callers that only need a URL.
 */

// One-year signed URLs, matching resolveProductImages / buildBrandKit / the bridge.
const SIGNED_URL_TTL_SECONDS = 31536000;

async function signBatch(supabase, bucket, paths) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrls(unique, SIGNED_URL_TTL_SECONDS);
  if (error) {
    console.warn(`[resolveAssetMedia] createSignedUrls(${bucket}) failed:`, error.message);
    return new Map();
  }
  // createSignedUrls preserves input order — align by index back to the path.
  const map = new Map();
  (data || []).forEach((row, i) => {
    if (row?.signedUrl && !row.error) map.set(unique[i], row.signedUrl);
  });
  return map;
}

const isVideoRow = (r) => r?.file_type === "video" || !!r?.mime_type?.startsWith("video/");

/**
 * @returns {Promise<Record<string, {url, mimeType, fileType, isVideo}>>}
 */
export async function resolveAssetMedia(supabase, userId, assetIds) {
  const ids = (Array.isArray(assetIds) ? assetIds : []).filter(
    (id) => typeof id === "string" && id,
  );
  if (ids.length === 0) return {};
  const { data: rows = [] } = await supabase
    .from("assets")
    .select("id, storage_path, mime_type, file_type, file_name")
    .eq("user_id", userId)
    .in("id", ids);

  const withPaths = (rows || []).filter((r) => r?.storage_path);
  if (withPaths.length === 0) return {};
  const [images, videos] = await Promise.all([
    signBatch(supabase, "assets", withPaths.filter((r) => !isVideoRow(r)).map((r) => r.storage_path)),
    signBatch(supabase, "videos", withPaths.filter(isVideoRow).map((r) => r.storage_path)),
  ]);

  const out = {};
  for (const row of withPaths) {
    const isVideo = isVideoRow(row);
    const url = (isVideo ? videos : images).get(row.storage_path);
    if (!url) continue;
    out[row.id] = { url, mimeType: row.mime_type || null, fileType: row.file_type || null, isVideo, name: row.file_name || null };
  }
  return out;
}

/** id → signed URL. Back-compat view over resolveAssetMedia. */
export async function resolveAssetUrls(supabase, userId, assetIds) {
  const media = await resolveAssetMedia(supabase, userId, assetIds);
  return Object.fromEntries(Object.entries(media).map(([id, m]) => [id, m.url]));
}
