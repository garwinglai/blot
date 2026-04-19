/**
 * PATCH /api/messages/:id — update message metadata.
 *
 * Used by HITL approval cards (currently PlanEditApprovalCard) to persist their
 * click status into message metadata so the card renders consistently across
 * reloads, navigation, and logouts. Stale state is derived; click state is
 * persisted here.
 *
 * Allowed metadata updates: pending_action_status, applied_changes.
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
    const { pending_action_status, applied_changes } = body || {};

    if (!ALLOWED_STATUSES.has(pending_action_status)) {
      return NextResponse.json({ error: "Invalid pending_action_status" }, { status: 400 });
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

    const nextMetadata = {
      ...(existing.metadata || {}),
      pending_action_status,
      applied_action_at: new Date().toISOString(),
    };
    if (applied_changes != null) {
      nextMetadata.applied_changes = applied_changes;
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
