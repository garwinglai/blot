/**
 * Thumbnail generation + path conventions for stored assets.
 *
 * Thumbnails are pre-generated at upload time and stored alongside the
 * original under a `thumbs/` subfolder (kept inside the user's folder so the
 * existing per-user storage RLS still applies). We derive the thumb path by
 * convention from storage_path — no extra DB column needed. Reads sign both
 * paths; the UI prefers the thumb and falls back to the full image on error,
 * so assets uploaded before this existed keep working.
 */

import { loadSharp } from "./loadSharp";

export const THUMB_WIDTH = 400;
export const THUMB_BUCKET = "assets";

// Vector / animated formats we don't thumbnail (tiny already, or sharp can't
// rasterize without extra native deps). UI falls back to the full image.
const SKIP_MIME = new Set(["image/svg+xml"]);

/**
 * `userId/123_photo.jpg` → `userId/thumbs/123_photo.webp`
 */
export function deriveThumbPath(storagePath) {
  if (!storagePath || typeof storagePath !== "string") return null;
  const slash = storagePath.indexOf("/");
  if (slash === -1) return null;
  const userSeg = storagePath.slice(0, slash);
  const rest = storagePath.slice(slash + 1).replace(/\.[^/.]+$/, "");
  if (!rest) return null;
  return `${userSeg}/thumbs/${rest}.webp`;
}

/** Resize to a small webp. Preserves aspect (UI crops via object-cover). */
export async function makeThumbnailBuffer(sourceBuffer) {
  const sharp = await loadSharp();
  if (!sharp) return null;
  return sharp(sourceBuffer, { failOn: "none", animated: false })
    .rotate()
    .resize(THUMB_WIDTH, THUMB_WIDTH, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 62 })
    .toBuffer();
}

/**
 * Best-effort: generate + upload a thumbnail for an already-stored asset.
 * Never throws and never blocks the caller — returns the thumb path or null.
 */
export async function uploadThumbnail({ supabase, storagePath, sourceBuffer, mimeType, bucket = THUMB_BUCKET }) {
  try {
    if (!sourceBuffer || (mimeType && SKIP_MIME.has(mimeType))) return null;
    const thumbPath = deriveThumbPath(storagePath);
    if (!thumbPath) return null;
    const thumb = await makeThumbnailBuffer(sourceBuffer);
    if (!thumb) return null; // sharp unavailable — UI falls back to the full image
    const { error } = await supabase.storage
      .from(bucket)
      .upload(thumbPath, thumb, { contentType: "image/webp", upsert: true });
    if (error) {
      console.warn("[Thumb] upload failed:", error.message);
      return null;
    }
    return thumbPath;
  } catch (e) {
    console.warn("[Thumb] generate failed:", e?.message);
    return null;
  }
}
