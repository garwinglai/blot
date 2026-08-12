/**
 * Durable storage for competitor-research creative the user explicitly saved.
 *
 * Browsed research stays ephemeral (served live via /api/research/image). Only
 * when a user bookmarks an ad/post do we copy the poster image into our own
 * Supabase Storage bucket: Meta's signed CDN urls expire, so a saved item would
 * otherwise 404 within hours/days. We store the small poster only, never video,
 * keyed deterministically by asset id so re-saving overwrites rather than
 * orphaning. Storage scales with saves (human-paced), not searches.
 */

import { COMPETITOR_DIR } from "@/lib/assets/competitorReference";

const FETCH_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

function extFromMime(mime) {
  if (mime === "image/png") return "png";
  if (mime === "image/gif") return "gif";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

/**
 * Copy a (fresh) creative image into our bucket. Best-effort: returns null on any
 * failure so the caller can still save the row with the original live url.
 * Returns { url, path } on success.
 */
export async function storeCreativeThumbnail(supabase, userId, { key, imageUrl }) {
  if (!imageUrl || !userId) return null;
  try {
    const res = await fetch(imageUrl, { headers: { "user-agent": FETCH_UA } });
    if (!res.ok) return null;
    const mime = res.headers.get("content-type")?.split(";")[0] || "image/jpeg";
    if (!ALLOWED_MIMES.has(mime)) return null;
    if (Number(res.headers.get("content-length") || "0") > MAX_BYTES) return null;

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > MAX_BYTES) return null;

    const safeKey =
      String(key || "thumb").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80) || "thumb";
    const path = `${userId}/${COMPETITOR_DIR}/${safeKey}.${extFromMime(mime)}`;

    const { error: upErr } = await supabase.storage
      .from("assets")
      .upload(path, buf, { contentType: mime, upsert: true });
    if (upErr) return null;

    const { data: signed, error: signErr } = await supabase.storage
      .from("assets")
      .createSignedUrl(path, 31536000); // 1 year, matches house pattern
    if (signErr || !signed?.signedUrl) {
      await supabase.storage.from("assets").remove([path]);
      return null;
    }
    // mime + bytes come back too: the caller mirrors this object into an `assets`
    // row, whose file_type/mime_type/file_size are NOT NULL. Re-deriving them
    // there would mean fetching the image a second time.
    return { url: signed.signedUrl, path, mime, bytes: buf.byteLength };
  } catch {
    return null;
  }
}

/** Best-effort GC when a saved item is removed. A stray object is cheap+harmless. */
export async function removeStoredThumbnail(supabase, path) {
  if (!path) return;
  try {
    await supabase.storage.from("assets").remove([path]);
  } catch {
    /* ignore */
  }
}
