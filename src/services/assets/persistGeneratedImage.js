/**
 * Persist a freshly-generated image to durable storage IMMEDIATELY, under a
 * CONVERSATION-SCOPED prefix — before the user decides whether to keep it.
 *
 * Why: the model returns an ephemeral Fal CDN URL. If the envelope kept that
 * URL, reloading the chat tomorrow would show a broken image and Save would
 * 502 (the Fal URL is gone). So we copy the bytes into our own bucket right
 * away and the envelope holds a durable signed URL.
 *
 * Lifecycle (BLOT-IMAGE-STUDIO-BUILD.md "Persistence"):
 *   - stored at  assets/{userId}/chat-generated/{conversationId}/{id}.{ext}
 *   - deleted when the conversation is deleted (prefix sweep — see the
 *     conversation-delete cleanup hook)
 *   - NOT an assets-table row. "Save to library" (save-generated) promotes a
 *     copy to the permanent library so it survives conversation deletion.
 *
 * Distinct from saveImageToAssets, which writes a PERMANENT library asset row.
 *
 * @param {Object} args
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.conversationId
 * @param {string} args.id — stable envelope id (also the file name)
 * @param {string} args.sourceUrl — the Fal result URL to copy
 * @param {string} [args.derivationType]
 * @returns {Promise<{url: string, storagePath: string} | null>} null on failure
 */

import { getImageExtension } from "./saveImageToAssets";

const SIGNED_URL_TTL_SECONDS = 31_536_000; // 1 year — matches upload/save-generated
const FETCH_TIMEOUT_MS = 15_000;
const MAX_BYTES = 15 * 1024 * 1024;

export function chatGeneratedPrefix(userId, conversationId) {
  return `${userId}/chat-generated/${conversationId}`;
}

/**
 * Delete every chat-scoped generated image for a conversation. Called when the
 * conversation is deleted (BLOT-IMAGE-STUDIO-BUILD.md lifecycle).
 *
 * SAFE BY CONSTRUCTION: it only ever touches the
 * {userId}/chat-generated/{conversationId}/ prefix. Saved library assets live
 * at {userId}/{timestamp}_{file} — a different prefix — so they are never
 * removed here. A user's saved image survives conversation deletion.
 *
 * Best-effort: returns the count removed; logs and returns 0 on failure rather
 * than blocking the conversation delete.
 *
 * @returns {Promise<number>} number of storage objects removed
 */
export async function deleteChatGeneratedImages({ supabase, userId, conversationId }) {
  if (!supabase || !userId || !conversationId) return 0;
  const prefix = chatGeneratedPrefix(userId, conversationId);
  try {
    const { data: files, error: listErr } = await supabase.storage
      .from("assets")
      .list(prefix, { limit: 1000 });
    if (listErr) {
      console.warn("[deleteChatGeneratedImages] list failed:", listErr.message);
      return 0;
    }
    if (!files?.length) return 0;

    const paths = files.map((f) => `${prefix}/${f.name}`);
    const { error: removeErr } = await supabase.storage.from("assets").remove(paths);
    if (removeErr) {
      console.warn("[deleteChatGeneratedImages] remove failed:", removeErr.message);
      return 0;
    }
    return paths.length;
  } catch (err) {
    console.warn("[deleteChatGeneratedImages] error:", err?.message);
    return 0;
  }
}

/**
 * @param {Object} args
 * @param {string} [args.sourceUrl] — remote image to pull down (Fal results).
 * @param {Buffer} [args.sourceBuffer] — bytes we already hold. The deterministic
 *   ad renderer produces a PNG in-process, and round-tripping it through a
 *   public URL just to fetch it back would be a pointless upload + download.
 *   One of sourceUrl / sourceBuffer is required; the buffer wins when both are
 *   given.
 */
export async function persistGeneratedImage({
  supabase, userId, conversationId, id, sourceUrl, sourceBuffer = null, derivationType = "generated",
}) {
  try {
    let buffer;
    let contentType;

    if (sourceBuffer) {
      buffer = sourceBuffer;
      contentType = "image/png";
    } else {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      let response;
      try {
        response = await fetch(sourceUrl, { signal: controller.signal });
      } finally {
        clearTimeout(timeoutId);
      }
      if (!response.ok) {
        console.warn(`[persistGeneratedImage] fetch ${response.status} for ${sourceUrl}`);
        return null;
      }

      contentType = response.headers.get("content-type")?.split(";")[0] || "image/png";
      buffer = Buffer.from(await response.arrayBuffer());
    }

    if (buffer.length === 0 || buffer.length > MAX_BYTES) {
      console.warn(`[persistGeneratedImage] bad size: ${buffer.length} bytes`);
      return null;
    }

    const ext = getImageExtension(sourceUrl || ".png", contentType);
    const storagePath = `${chatGeneratedPrefix(userId, conversationId)}/${id}${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from("assets")
      .upload(storagePath, buffer, { contentType, upsert: true });
    if (uploadErr) {
      console.warn("[persistGeneratedImage] upload failed:", uploadErr.message);
      return null;
    }

    const { data: signed, error: signErr } = await supabase.storage
      .from("assets")
      .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
    if (signErr || !signed?.signedUrl) {
      await supabase.storage.from("assets").remove([storagePath]);
      console.warn("[persistGeneratedImage] sign failed:", signErr?.message);
      return null;
    }

    return { url: signed.signedUrl, storagePath };
  } catch (err) {
    console.warn(`[persistGeneratedImage] error (${derivationType}):`, err?.message);
    return null;
  }
}
