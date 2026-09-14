/**
 * Write one key of `conversations.metadata` without clobbering the others.
 *
 * Every tool on a turn writes to the same JSONB row, so a write must re-read the row,
 * change only its own key, and write the whole object back. Two of these running
 * concurrently still lose one key, so callers on the same turn await them in sequence.
 *
 * `mutate(existing)` returns the next value for the key, or null to skip the write.
 * The in-memory conversation is updated too, so the rest of the turn reads what was
 * just written instead of the row as it was when the turn started.
 */
export async function mergeConversationKey({
  supabase, userId, conversationId, conversation = null, key, mutate,
}) {
  if (!supabase || !userId || !conversationId || !key) {
    return { persisted: false, skipped: "missing_args" };
  }

  const { data: fresh, error: readErr } = await supabase
    .from("conversations")
    .select("metadata")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (readErr || !fresh) return { persisted: false, skipped: "fresh_read_failed" };

  const freshMeta = fresh.metadata || {};
  const existing = freshMeta[key] && typeof freshMeta[key] === "object" ? freshMeta[key] : null;
  const next = mutate(existing);
  if (!next) return { persisted: false, skipped: "no_change" };

  const nextMeta = { ...freshMeta, [key]: next };
  const { error: writeErr } = await supabase
    .from("conversations")
    .update({ metadata: nextMeta })
    .eq("id", conversationId)
    .eq("user_id", userId);
  if (writeErr) return { persisted: false, skipped: "write_failed" };

  if (conversation && typeof conversation === "object") conversation.metadata = nextMeta;
  return { persisted: true, value: next };
}
