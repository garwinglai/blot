/**
 * Server-side "save a generated clip to the library" — the video sibling of
 * saveImageToAssets. Fetches a clip URL, uploads it to the `videos` bucket, and
 * inserts an `assets` row (file_type='video') so the clip is a first-class
 * library asset that resolveAssetMedia resolves as a video downstream.
 *
 * The existing save path for generated clips lives inline in the
 * /api/assets/save-generated-video route (it also updates a chat envelope). This
 * is the same storage+row work as a plain function so background builders
 * (buildCohortCreatives) can persist a generated reel without an HTTP hop.
 *
 * Returns { success, data: { id, url }, error } — same contract as
 * saveImageToAssets, so the cohort binder treats image and video uniformly.
 */

import { sanitizeFilenameBase } from "@/lib/utils/filename";

const MAX_BYTES = 100 * 1024 * 1024; // matches the videos bucket ceiling
const FETCH_TIMEOUT_MS = 120_000; // clips are large; allow the download

function extForMime(mime) {
  if (mime === "video/quicktime") return "mov";
  if (mime === "video/webm") return "webm";
  return "mp4";
}

/**
 * @param {object} params
 * @param {string} params.videoUrl - the clip URL to fetch (ephemeral Fal CDN url)
 * @param {string} params.fileName - base file name (without extension)
 * @param {string} params.userId
 * @param {object} params.supabase - authenticated Supabase client
 * @param {string|null} [params.description]
 * @param {string|null} [params.sourceUrl]
 * @returns {Promise<{success: boolean, data: {id: string, url: string}|null, error: string|null}>}
 */
/**
 * @param {Object} args
 * @param {string} [args.videoUrl] — fetch the clip from here.
 * @param {Buffer} [args.videoBuffer] — ⚠️ OR pass the bytes directly, which is REQUIRED once
 *   a clip has been composed locally. The text-plate overlay produces a new mp4 that exists
 *   only in memory, and `videoUrl` at that point still points at the WITHOUT-text original —
 *   so fetching the url would silently save the wrong clip and every burned word would
 *   vanish between render and library. Buffer wins when both are given.
 */
export async function saveVideoToAssets({ videoUrl, videoBuffer = null, fileName, userId, supabase, description = null, sourceUrl = null }) {
  if ((!videoUrl && !videoBuffer) || !userId || !supabase) {
    return { success: false, data: null, error: "missing_args" };
  }
  try {
    let mimeType = "video/mp4";
    let buffer;
    if (videoBuffer) {
      buffer = Buffer.isBuffer(videoBuffer) ? videoBuffer : Buffer.from(videoBuffer);
    } else {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      let response;
      try {
        response = await fetch(videoUrl, { signal: controller.signal });
      } finally {
        clearTimeout(timeoutId);
      }
      if (!response.ok) return { success: false, data: null, error: `HTTP ${response.status}` };
      mimeType = response.headers.get("content-type")?.split(";")[0] || "video/mp4";
      buffer = Buffer.from(await response.arrayBuffer());
    }
    if (buffer.length === 0) return { success: false, data: null, error: "empty clip" };
    if (buffer.length > MAX_BYTES) return { success: false, data: null, error: "clip too large (>100MB)" };

    // Same rule as saveImageToAssets: the name comes from outside, so it can't
    // go into a storage key unsanitized.
    const safeFileName = `${sanitizeFilenameBase(fileName)}.${extForMime(mimeType)}`;
    const storagePath = `${userId}/${Date.now()}_${safeFileName}`;

    const { error: uploadErr } = await supabase.storage
      .from("videos")
      .upload(storagePath, buffer, { contentType: mimeType, upsert: false });
    if (uploadErr) return { success: false, data: null, error: uploadErr.message };

    const { data: signed, error: signErr } = await supabase.storage
      .from("videos")
      .createSignedUrl(storagePath, 31_536_000);
    if (signErr || !signed?.signedUrl) {
      await supabase.storage.from("videos").remove([storagePath]);
      return { success: false, data: null, error: signErr?.message || "sign_failed" };
    }

    const { data: asset, error: dbErr } = await supabase
      .from("assets")
      .insert({
        user_id: userId,
        file_name: safeFileName,
        file_type: "video",
        file_size: buffer.length,
        storage_path: storagePath,
        mime_type: mimeType,
        source_url: sourceUrl || signed.signedUrl,
        description: description || "AI-generated product-motion video",
      })
      .select()
      .single();
    if (dbErr || !asset?.id) {
      await supabase.storage.from("videos").remove([storagePath]);
      return { success: false, data: null, error: dbErr?.message || "db_insert_failed" };
    }

    return { success: true, data: { id: asset.id, url: signed.signedUrl }, error: null };
  } catch (err) {
    console.warn("[saveVideoToAssets] error:", err?.message);
    return { success: false, data: null, error: err?.message || "unknown" };
  }
}
