/**
 * Durable, conversation-level accumulator of every asset the user shares
 * (drag-drop uploads + #-mentions), stored at `metadata.shared_asset_ids` —
 * INDEPENDENT of any working_draft.
 *
 * Why this exists (the bug it fixes): the one-shot build_campaign flow never
 * creates a working_draft, so persistAssetMentions (which requires one) always
 * no-ops and `working_draft.user_inputs.asset_ids` stays empty. The result: an
 * asset shared on turn 1 (e.g. a video) is invisible on the later "build it"
 * turn, so the video gets dropped and an image is generated in its place. This
 * store survives across turns regardless of working_draft, so the gather vision
 * pass + build see the full shared set no matter which turn each asset arrived.
 *
 * Fresh-read-before-write (mirrors persistAssetMentions) so a parallel turn's
 * metadata writes aren't clobbered. Dedupes, preserves order, caps the list.
 * Best-effort: any failure returns { persisted: false } without throwing.
 */

const MAX_SHARED_ASSET_IDS = 20;

/** Coerce mixed inputs (bare id strings or { id }/{ assetId } objects) to a clean string[]. */
function normalizeIds(raw) {
  const out = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const id = typeof item === "string" ? item : item?.id || item?.assetId;
    if (typeof id === "string" && id.trim().length > 0) out.push(id.trim());
  }
  return out;
}

/** Pure merge → { merged, changed }. Dedupes, preserves first-appearance order, caps. */
function mergeIds(existing, incomingRaw) {
  const current = Array.isArray(existing) ? existing.filter((id) => typeof id === "string" && id) : [];
  const incoming = normalizeIds(incomingRaw);
  if (incoming.length === 0) return { merged: current, changed: false };
  const seen = new Set(current);
  const next = [...current];
  let added = 0;
  for (const id of incoming) {
    if (seen.has(id)) continue;
    seen.add(id);
    next.push(id);
    added += 1;
  }
  if (added === 0) return { merged: current, changed: false };
  const capped = next.length > MAX_SHARED_ASSET_IDS ? next.slice(next.length - MAX_SHARED_ASSET_IDS) : next;
  return { merged: capped, changed: true };
}

export { mergeIds as _mergeSharedIds };

export async function persistSharedAssetIds({ supabase, userId, conversationId, conversation, assetIds }) {
  if (!supabase || !userId || !conversationId) return { persisted: false, skipped: "missing_args" };
  const incoming = normalizeIds(assetIds);
  if (incoming.length === 0) return { persisted: false, skipped: "no_assets" };

  // Quick in-memory check to skip the DB round-trip when nothing is new.
  const inMemory = conversation?.metadata?.shared_asset_ids;
  if (!mergeIds(inMemory, incoming).changed) return { persisted: false, skipped: "no_change" };

  // Fresh read so a parallel turn's metadata isn't clobbered — only touch
  // shared_asset_ids; every other metadata field passes through untouched.
  const { data: fresh, error: readErr } = await supabase
    .from("conversations")
    .select("metadata")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (readErr || !fresh) return { persisted: false, skipped: "fresh_read_failed" };

  const freshMeta = fresh.metadata || {};
  const { merged, changed } = mergeIds(freshMeta.shared_asset_ids, incoming);
  if (!changed) return { persisted: false, skipped: "no_change_after_refetch" };

  const nextMeta = { ...freshMeta, shared_asset_ids: merged };
  const { error: writeErr } = await supabase
    .from("conversations")
    .update({ metadata: nextMeta })
    .eq("id", conversationId)
    .eq("user_id", userId);
  if (writeErr) return { persisted: false, skipped: "write_failed" };

  // Mirror in-memory so the rest of this turn sees the accumulated set.
  if (conversation?.metadata) conversation.metadata = nextMeta;
  return { persisted: true, count: merged.length };
}
