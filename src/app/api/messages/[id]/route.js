/**
 * PATCH /api/messages/:id — update message metadata.
 *
 * Used by HITL approval cards (currently PlanEditApprovalCard) to persist their
 * click status into message metadata so the card renders consistently across
 * reloads, navigation, and logouts. Stale state is derived; click state is
 * persisted here.
 *
 * Allowed metadata updates: pending_action_status, applied_changes,
 * pending_action_payload.
 *
 * `pending_action_payload` replaces the payload of the message's existing
 * pending_action, and only that — the action name and id are re-attached from
 * what's stored, so a card can never rewrite itself into a different action.
 * The ad-redraft card uses it when the user redrafts one row or edits the
 * proposed image: without persistence those in-place changes would vanish on
 * the next message refetch.
 *
 * Validation: the user must own the message's conversation.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

const ALLOWED_STATUSES = new Set(["pending", "applied", "kept_as_is", "dismissed"]);

export async function PATCH(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const { pending_action_status, applied_changes, pending_action_payload } = body || {};

    // A payload-only update carries no status — the card is still pending, it
    // just holds different content than it did a moment ago.
    const isPayloadOnly = pending_action_payload != null && pending_action_status === undefined;
    if (!isPayloadOnly && !ALLOWED_STATUSES.has(pending_action_status)) {
      return NextResponse.json({ error: "Invalid pending_action_status" }, { status: 400 });
    }
    if (pending_action_payload != null && typeof pending_action_payload !== "object") {
      return NextResponse.json({ error: "pending_action_payload must be an object" }, { status: 400 });
    }

    // Fetch the message + parent conversation to verify ownership
    const { data: existing, error: fetchErr } = await supabase
      .from("chat_messages")
      .select("id, metadata, conversation_id")
      .eq("id", id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    const { data: conv, error: convErr } = await supabase
      .from("conversations")
      .select("id, user_id")
      .eq("id", existing.conversation_id)
      .single();

    if (convErr || !conv || conv.user_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const nextMetadata = { ...(existing.metadata || {}) };
    if (!isPayloadOnly) {
      nextMetadata.pending_action_status = pending_action_status;
      nextMetadata.applied_action_at = new Date().toISOString();
    }
    if (applied_changes != null) {
      nextMetadata.applied_changes = applied_changes;
    }
    if (pending_action_payload != null) {
      // Swap ONLY the payload. Everything else about the action — its name, its
      // id — comes from what's already stored, so this can never turn one kind
      // of card into another.
      const stored = existing.metadata?.pending_action;
      if (!stored?.action) {
        return NextResponse.json({ error: "Message has no pending action to update" }, { status: 400 });
      }
      nextMetadata.pending_action = { ...stored, payload: pending_action_payload };
    }

    // Update is gated by RLS — see the "Users can update messages in their
    // conversations" policy on chat_messages. The policy ensures the user
    // can only update messages whose parent conversation they own.
    const { data: updated, error: updateErr } = await supabase
      .from("chat_messages")
      .update({ metadata: nextMetadata })
      .eq("id", id)
      .select("id, metadata")
      .single();

    if (updateErr) {
      console.error("[messages/patch]", updateErr);
      return NextResponse.json({ error: "Failed to update message" }, { status: 500 });
    }

    return NextResponse.json({ message: updated });
  } catch (err) {
    console.error("[messages/patch]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
