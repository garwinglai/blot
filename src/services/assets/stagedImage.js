/**
 * Staged images: how an edited picture reaches the server without passing through it.
 *
 * Vercel refuses any request body over 4.5 MB. A full-size ad (1856x2304 PNG, about
 * 5.3 MB, 7 MB as base64) sent inside a JSON body came back 413 before our code ran,
 * so "Use this version" could not save the very size Meta wants. Same fix the video
 * upload uses: the browser uploads straight to storage with a one-time signed link
 * (stageUploadPath + createSignedUploadUrl), and the save route gets only the path.
 *
 * claimStagedImage is the save route's half. It trusts nothing about the path: it must
 * be this user's staging slot, the bytes must really be a PNG, JPEG or WebP under the
 * ceiling, and the file is COPIED to where the route keeps it, then the staged copy is
 * deleted. Copy, not move: the assets bucket lets a signed-in user insert and delete
 * but not update, and a move is an update ("Object not found", live 2026-11-19).
 * Both are server-side storage calls, so the bytes still never pass through us.
 */

import { randomUUID } from "crypto";

export const STAGED_MAX_BYTES = 15 * 1024 * 1024; // matches the assets upload ceiling
export const STAGED_EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** A fresh staging path for this user, or null for a type we don't take. */
export function stageUploadPath(userId, mime) {
  const ext = STAGED_EXT[mime];
  return ext && userId ? `${userId}/staged/${randomUUID()}.${ext}` : null;
}

/** Whether a client-sent path is one of THIS user's staging slots. Pure. */
export function isOwnStagedPath(userId, path) {
  if (typeof path !== "string" || !userId) return false;
  const esc = String(userId).replace(/[^0-9a-zA-Z-]/g, "");
  return new RegExp(`^${esc}/staged/${UUID}\\.(png|jpg|webp)$`, "i").test(path);
}

/** The image type the bytes actually are, by their first bytes. Pure. */
export function sniffImageMime(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

/**
 * Check a staged upload and copy it to `destPathFor(ext)`.
 * @returns {Promise<{ok: true, path: string, mime: string, size: number} | {ok: false, error: string, status: number}>}
 */
export async function claimStagedImage(supabase, userId, stagedPath, destPathFor) {
  if (!isOwnStagedPath(userId, stagedPath)) return { ok: false, error: "Invalid upload path", status: 400 };
  const bucket = supabase.storage.from("assets");
  const { data: blob, error: dlErr } = await bucket.download(stagedPath);
  if (dlErr || !blob) return { ok: false, error: "Upload not found", status: 404 };
  const buf = Buffer.from(await blob.arrayBuffer());
  const mime = sniffImageMime(buf);
  if (!mime || buf.length > STAGED_MAX_BYTES) {
    await bucket.remove([stagedPath]);
    return { ok: false, error: "Upload must be a PNG, JPEG or WebP under 15 MB", status: 400 };
  }
  const path = destPathFor(STAGED_EXT[mime]);
  const { error: cpErr } = await bucket.copy(stagedPath, path);
  if (cpErr) return { ok: false, error: "Failed to save the upload", status: 500 };
  await bucket.remove([stagedPath]);
  return { ok: true, path, mime, size: buf.length };
}
