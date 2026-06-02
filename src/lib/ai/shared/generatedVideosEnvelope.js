/**
 * Standardized envelope for AI-generated videos (reels) attached to a chat
 * message — the video parallel of generatedImagesEnvelope. Reel-generation tools
 * emit results into `chat_messages.metadata.generated_videos`; the chat UI
 * renders one GeneratedVideoCard per entry.
 *
 * SHAPE (per entry):
 * {
 *   id:                string,        // generation uuid
 *   url:               string,        // durable signed video URL (or ephemeral Fal URL)
 *   derivation_type:   string,        // 'reel'
 *   source_asset_id:   string | null, // the starting image asset, if known
 *   saved_to_asset_id: string | null, // populated on save-to-library (future)
 *   generated_at:      string,        // ISO timestamp
 *   prompt:            string | null, // the motion direction
 * }
 */

export const VIDEO_DERIVATION_TYPES = ["reel"];

export function validateGeneratedVideo(entry) {
  if (!entry || typeof entry !== "object") return { valid: false, reason: "entry must be an object" };
  if (typeof entry.id !== "string" || entry.id.length === 0) return { valid: false, reason: "id required" };
  if (typeof entry.url !== "string" || !/^https?:\/\//.test(entry.url)) {
    return { valid: false, reason: "url must be an http(s) URL" };
  }
  return { valid: true, reason: null };
}

export function makeGeneratedVideo({ id, url, derivation_type = "reel", source_asset_id = null, prompt = null }) {
  return {
    id,
    url,
    derivation_type,
    source_asset_id,
    saved_to_asset_id: null,
    generated_at: new Date().toISOString(),
    prompt,
  };
}

/** Return a new array with the entry's saved_to_asset_id set (pure). */
export function markVideoEntrySaved(generatedVideos, entryId, savedAssetId) {
  if (!Array.isArray(generatedVideos)) return generatedVideos;
  return generatedVideos.map((entry) =>
    entry?.id === entryId ? { ...entry, saved_to_asset_id: savedAssetId } : entry,
  );
}

/** Has this entry been promoted to a library asset? */
export function isVideoEntrySaved(entry) {
  return Boolean(entry?.saved_to_asset_id);
}
