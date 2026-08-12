/**
 * Persist a freshly-generated reel clip to durable storage immediately, under a
 * CONVERSATION-SCOPED prefix in the shared "videos" bucket — the same place
 * home-panel video uploads live. Mirrors persistGeneratedImage.
 *
 * Why: the model returns an ephemeral Fal CDN URL that expires. We copy the
 * bytes into our own bucket right away so the envelope holds a durable signed
 * URL that still plays on reload.
 *
 *   stored at  videos/{userId}/chat-generated/{conversationId}/{id}.mp4
 *
 * Best-effort: returns null on any failure so the caller falls back to the
 * ephemeral Fal URL (degraded — plays this turn, may break on reload).
 *
 * ⚠️ PASS `buffer` FOR A CLIP WE COMPOSED OURSELVES. A clip with words burned onto it exists
 * only as local bytes — there is no url to fetch it back from. Re-downloading `sourceUrl`
 * there would silently store the ORIGINAL, wordless render and throw the text away, which is
 * a bug we have already shipped once on the sibling save path.
 *
 * @param {Buffer} [args.buffer] — the bytes to store. When given, sourceUrl is only kept for
 *   the record and nothing is downloaded.
 * @returns {Promise<{url: string, storagePath: string} | null>}
 */

const SIGNED_URL_TTL_SECONDS = 31_536_000; // 1 year — matches the image path
const FETCH_TIMEOUT_MS = 120_000; // clips are larger than images; allow the download
const MAX_BYTES = 100 * 1024 * 1024; // matches the videos bucket ceiling

function extForMime(mime) {
  if (mime === "video/quicktime") return "mov";
  if (mime === "video/webm") return "webm";
  return "mp4";
}

export function chatGeneratedVideoPrefix(userId, conversationId) {
  return `${userId}/chat-generated/${conversationId}`;
}

export async function persistGeneratedVideo({ supabase, userId, conversationId, id, sourceUrl, buffer: given = null }) {
  if (!supabase || !userId || !conversationId) return null;
  if (!given && !sourceUrl) return null;
  try {
    let contentType = "video/mp4";
    let buffer = given;
    if (!buffer) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      let response;
      try {
        response = await fetch(sourceUrl, { signal: controller.signal });
      } finally {
        clearTimeout(timeoutId);
      }
      if (!response.ok) {
        console.warn(`[persistGeneratedVideo] fetch ${response.status} for ${sourceUrl}`);
        return null;
      }
      contentType = response.headers.get("content-type")?.split(";")[0] || "video/mp4";
      buffer = Buffer.from(await response.arrayBuffer());
    }
    if (buffer.length === 0 || buffer.length > MAX_BYTES) {
      console.warn(`[persistGeneratedVideo] bad size: ${buffer.length} bytes`);
      return null;
    }

    const storagePath = `${chatGeneratedVideoPrefix(userId, conversationId)}/${id}.${extForMime(contentType)}`;

    const { error: uploadErr } = await supabase.storage
      .from("videos")
      .upload(storagePath, buffer, { contentType, upsert: true });
    if (uploadErr) {
      console.warn("[persistGeneratedVideo] upload failed:", uploadErr.message);
      return null;
    }

    const { data: signed, error: signErr } = await supabase.storage
      .from("videos")
      .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
    if (signErr || !signed?.signedUrl) {
      await supabase.storage.from("videos").remove([storagePath]);
      console.warn("[persistGeneratedVideo] sign failed:", signErr?.message);
      return null;
    }

    return { url: signed.signedUrl, storagePath };
  } catch (err) {
    console.warn("[persistGeneratedVideo] error:", err?.message);
    return null;
  }
}
