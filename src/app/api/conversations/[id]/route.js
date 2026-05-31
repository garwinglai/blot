/**
 * Single Conversation API Route
 * GET /api/conversations/[id] - Get conversation with messages
 * PATCH /api/conversations/[id] - Update conversation (title)
 * DELETE /api/conversations/[id] - Delete conversation
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { deleteChatGeneratedImages } from "@/services/assets/persistGeneratedImage";

export async function GET(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    const { id } = await params;

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Get conversation
    const { data: conversation, error: convError } = await supabase
      .from("conversations")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (convError || !conversation) {
      return NextResponse.json(
        { error: "Conversation not found" },
        { status: 404 }
      );
    }

    // Get messages
    const { data: messages, error: msgError } = await supabase
      .from("chat_messages")
      .select("*")
      .eq("conversation_id", id)
      .order("created_at", { ascending: true });

    if (msgError) {
      console.error("Failed to fetch messages:", msgError);
    }

    return NextResponse.json({
      conversation,
      messages: messages || [],
    });

  } catch (error) {
    console.error("Conversation GET Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch conversation" },
      { status: 500 }
    );
  }
}

export async function PATCH(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    const { id } = await params;

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { title, metadata: incomingMeta } = body;

    const updates = { updated_at: new Date().toISOString() };
    if (title !== undefined) updates.title = title;

    if (incomingMeta) {
      const { data: existing } = await supabase
        .from("conversations")
        .select("metadata")
        .eq("id", id)
        .eq("user_id", user.id)
        .single();

      const existingMeta = existing?.metadata || {};
      updates.metadata = {
        ...existingMeta,
        ...incomingMeta,
      };
    }

    const { data: conversation, error } = await supabase
      .from("conversations")
      .update(updates)
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .single();

    if (error) {
      console.error("Failed to update conversation:", error);
      return NextResponse.json(
        { error: "Failed to update conversation" },
        { status: 500 }
      );
    }

    return NextResponse.json({ conversation });

  } catch (error) {
    console.error("Conversation PATCH Error:", error);
    return NextResponse.json(
      { error: "Failed to update conversation" },
      { status: 500 }
    );
  }
}

export async function DELETE(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    const { id } = await params;

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Delete draft plans tied to this conversation (they're conversation artifacts)
    await supabase
      .from("campaign_plans")
      .delete()
      .eq("conversation_id", id)
      .eq("user_id", user.id)
      .eq("status", "draft");

    // Remove chat-scoped generated images from storage. Best-effort and
    // prefix-scoped — saved library assets live elsewhere and are untouched.
    await deleteChatGeneratedImages({ supabase, userId: user.id, conversationId: id });

    const { error } = await supabase
      .from("conversations")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      console.error("Failed to delete conversation:", error);
      return NextResponse.json(
        { error: "Failed to delete conversation" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });

  } catch (error) {
    console.error("Conversation DELETE Error:", error);
    return NextResponse.json(
      { error: "Failed to delete conversation" },
      { status: 500 }
    );
  }
}
