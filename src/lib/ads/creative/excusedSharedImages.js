/**
 * Which shared finished-ads the owner has already said are NOT being copied.
 *
 * propose_ad_scenes refuses to draft while an ad_ready shared image is neither
 * bound to an ad nor excused, and that refusal tells the model to go ask the
 * owner. Without a record of the answer the question is asked from durable state
 * every turn while the answer lives only in chat prose, so the owner answers the
 * same question forever. Live 2026-08-18: three times in four minutes, each time
 * opening by acknowledging they had already answered.
 *
 * So the answer is written down. Once an image is excused it stays excused, and
 * the gate keeps doing its real job — catching an image nobody has accounted for.
 *
 * Binding is NOT recorded here: a bound image is already visible in the stored
 * scene it is bound to, and a second copy would be free to disagree with it.
 */

export const EXCUSED_IMAGES_KEY = "excused_shared_images";

/** Asset ids the owner has already excused in this conversation. */
export function readExcusedImages(conversation) {
  const raw = conversation?.metadata?.[EXCUSED_IMAGES_KEY];
  return new Set(Array.isArray(raw?.asset_ids) ? raw.asset_ids.filter((id) => typeof id === "string") : []);
}

/**
 * Add asset ids to the excused set.
 *
 * Fresh-read-before-write, touching ONLY this key, so a parallel turn's metadata
 * survives (same contract as persistApprovedScenes). Best-effort: a failure
 * returns { persisted: false } rather than throwing — the turn already has the
 * owner's answer, and losing the note costs a repeated question, not the build.
 * That promise is why the whole body is wrapped: this runs inside a gate the
 * owner is already stuck behind, and it must never be the thing that fails.
 */
export async function persistExcusedImages({
  supabase, userId, conversationId, conversation, assetIds,
}) {
  if (!supabase || !userId || !conversationId) return { persisted: false, skipped: "missing_args" };
  const incoming = (Array.isArray(assetIds) ? assetIds : []).filter((id) => typeof id === "string" && id);
  if (incoming.length === 0) return { persisted: false, skipped: "nothing_to_add" };

  try {
    return await write();
  } catch {
    return { persisted: false, skipped: "threw" };
  }

  async function write() {
  const { data: fresh, error: readErr } = await supabase
    .from("conversations")
    .select("metadata")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (readErr || !fresh) return { persisted: false, skipped: "fresh_read_failed" };

  const freshMeta = fresh.metadata || {};
  const existing = Array.isArray(freshMeta[EXCUSED_IMAGES_KEY]?.asset_ids)
    ? freshMeta[EXCUSED_IMAGES_KEY].asset_ids
    : [];
  const merged = [...new Set([...existing, ...incoming])];
  if (merged.length === existing.length) return { persisted: false, skipped: "no_change" };

  const nextMeta = { ...freshMeta, [EXCUSED_IMAGES_KEY]: { asset_ids: merged } };
  const { error: writeErr } = await supabase
    .from("conversations")
    .update({ metadata: nextMeta })
    .eq("id", conversationId)
    .eq("user_id", userId);
  if (writeErr) return { persisted: false, skipped: "write_failed" };

  // Mirror in-memory so the rest of this turn sees what it just recorded.
  if (conversation?.metadata) conversation.metadata = nextMeta;
  return { persisted: true, count: merged.length };
  }
}
