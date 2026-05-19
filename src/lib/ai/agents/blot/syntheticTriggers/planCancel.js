/**
 * Synthetic trigger — "Cancel plan" pill action.
 *
 * Deterministic: NO LLM call. Clears working_draft from conversation
 * metadata and inserts a short system-style assistant message confirming
 * the cancellation. Pill auto-hides on the next metadata refetch.
 *
 * Mounted at POST /api/blot/plan/cancel.
 */

const CANCEL_TEXT = "Plan canceled. What else can I help with?";

export async function runPlanCancelTrigger({
  supabase,
  userId,
  conversationId,
  conversation,
}) {
  const existing = conversation?.metadata || {};
  console.log("[blot:plan-cancel] entry", {
    conversationId,
    userId,
    hadDraft: !!existing.working_draft,
    draftFieldCount: existing.working_draft
      ? Object.keys(existing.working_draft.user_inputs || {}).length
      : 0,
    preservedMetadataKeys: Object.keys(existing).filter((k) => k !== "working_draft"),
  });

  if (!existing.working_draft) {
    console.warn("[blot:plan-cancel] no_active_plan");
    return { ok: false, error: "no_active_plan" };
  }

  // Match strategist's clearWorkingDraft pattern: set working_draft to null
  // rather than destructuring the key out. Both produce the same observable
  // state for downstream reads (`metadata?.working_draft` returns null), but
  // explicit null is the convention runStrategist uses and avoids any chance
  // of column-level RLS surprises with sparse JSONB updates.
  const updatedMeta = { ...existing, working_draft: null, mode: "converse" };

  const { error: updateError } = await supabase
    .from("conversations")
    .update({
      metadata: updatedMeta,
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversationId)
    .eq("user_id", userId);

  if (updateError) {
    console.error("[blot:plan-cancel] update_failed", { conversationId, updateError });
    return { ok: false, error: `cancel_db_failed: ${updateError.message}` };
  }

  const { data: assistantMessage } = await supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      role: "assistant",
      content: CANCEL_TEXT,
      metadata: { path: "blot_synthetic_plan_cancel" },
    })
    .select()
    .single();

  console.log("[blot:plan-cancel] done", {
    conversationId,
    assistantMessageId: assistantMessage?.id || null,
  });

  return { ok: true, assistantMessage };
}
