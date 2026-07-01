/**
 * Per-turn middleware — accumulates #-mentioned asset UUIDs into
 * working_draft.user_inputs.asset_ids on every chat turn that has an
 * active plan in progress.
 *
 * The planStart synthetic trigger handles the FIRST turn's mentions via
 * composePrefilled. For all subsequent turns, the user can keep dropping
 * in more assets (e.g. "and here are 2 more #image1 #image2") — this
 * middleware is what captures those into the working_draft so the
 * creative phase later sees the full set.
 *
 * Skip conditions (all are no-ops, no error):
 *   - No working_draft on conversation metadata → user hasn't started a
 *     plan, no place to persist; the strategist's intake-conversation
 *     path will pick up mentions when planStart fires
 *   - No asset mentions on this turn → nothing to merge
 *   - All mentioned assets already in working_draft → no DB write
 *
 * Uses optimistic read-then-write with a final write only when the
 * merged list actually changed. Safe against races: even if two turns
 * land simultaneously, both compute their own merged list off the
 * pre-existing one — at worst we drop a duplicate id, which mergeAssetMentions
 * already deduplicates anyway.
 *
 * @param {Object} params
 * @param {import("@supabase/supabase-js").SupabaseClient} params.supabase
 * @param {string} params.userId
 * @param {string} params.conversationId
 * @param {Object} params.conversation  — { id, metadata }
 * @param {Object} params.mentions       — { products, assets, brand }
 * @returns {Promise<{ persisted: boolean, count?: number, skipped?: string }>}
 */

// Hard cap on accumulated asset_ids to keep the working_draft JSONB lean.
// 20 is well above what any real plan chat will reference.
const MAX_ASSET_IDS = 20;

/**
 * Normalize the wire shape of mentions.assets into a clean string[] of UUIDs.
 * resolveMentionsFromText (client) hands bare id strings; older annotation-
 * driven callers may pass `{ id, ... }` objects. Tolerate both; drop garbage.
 */
function normalizeAssetMentions(rawMentions) {
  const list = Array.isArray(rawMentions) ? rawMentions : [];
  const ids = [];
  for (const item of list) {
    const id = typeof item === "string" ? item : item?.id;
    if (typeof id === "string" && id.trim().length > 0) ids.push(id.trim());
  }
  return ids;
}

/**
 * Merge new asset mentions into an existing asset_ids array. Pure — dedupes,
 * preserves first-appearance order, caps at MAX_ASSET_IDS. Returns
 * { merged, changed } so the caller can skip a write when nothing changed.
 */
function mergeAssetMentions(existing, newRaw) {
  const current = Array.isArray(existing) ? existing.filter((id) => typeof id === "string" && id) : [];
  const incoming = normalizeAssetMentions(newRaw);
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
  const capped = next.length > MAX_ASSET_IDS ? next.slice(next.length - MAX_ASSET_IDS) : next;
  return { merged: capped, changed: true };
}

export async function persistAssetMentions({
  supabase,
  userId,
  conversationId,
  conversation,
  mentions,
  extraAssetIds = [],
}) {
  if (!supabase || !userId || !conversationId) {
    return { persisted: false, skipped: "missing_args" };
  }
  // Every image the user shares this turn — #-mentioned library assets AND
  // drag-drop uploads (extraAssetIds, whose asset_id the client now carries
  // through). Accumulating uploads here is what lets the creative phase see
  // images shared mid-flow, not just the ones frozen into the plan.
  const assetMentions = [...(mentions?.assets || []), ...(extraAssetIds || [])];
  if (assetMentions.length === 0) {
    return { persisted: false, skipped: "no_mentions" };
  }
  const workingDraft = conversation?.metadata?.working_draft || null;
  if (!workingDraft) {
    return { persisted: false, skipped: "no_working_draft" };
  }

  const existingInputs = workingDraft.user_inputs || {};
  const { merged, changed } = mergeAssetMentions(
    existingInputs.asset_ids,
    assetMentions,
  );
  if (!changed) {
    return { persisted: false, skipped: "no_change" };
  }

  // Fetch latest metadata so a parallel turn's writes aren't clobbered.
  // We only overwrite the asset_ids field inside user_inputs — every other
  // field stays untouched.
  const { data: fresh, error: readErr } = await supabase
    .from("conversations")
    .select("metadata")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (readErr || !fresh) {
    console.warn("[persistAssetMentions] fresh read failed", {
      err: readErr?.message,
      conversationId,
    });
    return { persisted: false, skipped: "fresh_read_failed" };
  }

  const freshMeta = fresh.metadata || {};
  const freshDraft = freshMeta.working_draft;
  if (!freshDraft) {
    return { persisted: false, skipped: "draft_cleared_concurrently" };
  }

  // Re-merge against the fresh state in case a parallel turn already
  // wrote some of these ids — mergeAssetMentions is idempotent.
  const { merged: finalMerged, changed: finalChanged } = mergeAssetMentions(
    freshDraft.user_inputs?.asset_ids,
    assetMentions,
  );
  if (!finalChanged) {
    return { persisted: false, skipped: "no_change_after_refetch" };
  }

  const nextMeta = {
    ...freshMeta,
    working_draft: {
      ...freshDraft,
      user_inputs: {
        ...(freshDraft.user_inputs || {}),
        asset_ids: finalMerged,
      },
      updated_at: new Date().toISOString(),
    },
  };

  const { error: writeErr } = await supabase
    .from("conversations")
    .update({ metadata: nextMeta, updated_at: new Date().toISOString() })
    .eq("id", conversationId)
    .eq("user_id", userId);

  if (writeErr) {
    console.warn("[persistAssetMentions] write failed", {
      err: writeErr.message,
      conversationId,
    });
    return { persisted: false, skipped: "write_failed" };
  }

  // Mirror onto the in-memory `conversation` so downstream code in this
  // same turn (runBlot's working_draft read) sees the new asset_ids
  // without a refetch.
  if (conversation?.metadata) {
    conversation.metadata = nextMeta;
  }

  return { persisted: true, count: finalMerged.length };
}
