/**
 * Conversations API Route
 * GET /api/conversations - List user's conversations (optional ?campaignId= to filter)
 * POST /api/conversations - Create new conversation (optional body: { campaignId } for campaign scope)
 * DELETE /api/conversations - Delete all user's conversations
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function GET(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const campaignId = searchParams.get("campaignId");

    // !inner join ensures only conversations with at least 1 message are returned
    let query = supabase
      .from("conversations")
      .select("id, title, total_tokens, metadata, created_at, updated_at, chat_messages!inner(id)")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });

    if (campaignId) {
      query = query.contains("metadata", { campaign_id: campaignId });
    }

    const { data: conversations, error } = await query;

    if (error) {
      console.error("Failed to fetch conversations:", error);
      return NextResponse.json(
        { error: "Failed to fetch conversations" },
        { status: 500 }
      );
    }

    // Strip nested chat_messages from response
    const cleaned = conversations?.map(({ chat_messages, ...conv }) => conv) || [];
    return NextResponse.json({ conversations: cleaned });

  } catch (error) {
    console.error("Conversations GET Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch conversations" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Delete draft plans for this user (they're conversation artifacts)
    await supabase
      .from("campaign_plans")
      .delete()
      .eq("user_id", user.id)
      .eq("status", "draft");

    const { error } = await supabase
      .from("conversations")
      .delete()
      .eq("user_id", user.id);

    if (error) {
      console.error("Failed to delete all conversations:", error);
      return NextResponse.json(
        { error: "Failed to delete conversations" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Conversations DELETE Error:", error);
    return NextResponse.json(
      { error: "Failed to delete conversations" },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    let campaignId = null;
    let notificationTitle = null;
    let notificationBody = null;
    let notificationType = null;
    let notificationId = null;
    try {
      const body = await request.json();
      campaignId = body?.campaignId ?? null;
      notificationTitle = body?.notificationTitle ?? body?.notificationContext ?? null;
      notificationBody = body?.notificationBody ?? null;
      notificationType = body?.notificationType ?? null;
      notificationId = body?.notificationId ?? null;
    } catch {
      // No body or invalid JSON — create normal (home) conversation
    }

    // Clean up abandoned conversations (no title = never had a message processed, older than 1 min)
    const cutoff = new Date(Date.now() - 60000).toISOString();
    supabase
      .from("conversations")
      .delete()
      .eq("user_id", user.id)
      .is("title", null)
      .lt("created_at", cutoff)
      .then(() => {});

    const insertPayload = { user_id: user.id };
    const metadata = {};
    if (campaignId && typeof campaignId === "string") {
      metadata.type = "campaign";
      metadata.campaign_id = campaignId;
    }
    if (notificationTitle) {
      metadata.notification_context = {
        type: notificationType || "unknown",
        title: notificationTitle,
        body: notificationBody || "",
        notification_id: notificationId || null,
      };
    }
    if (Object.keys(metadata).length > 0) {
      insertPayload.metadata = metadata;
    }

    const { data: conversation, error } = await supabase
      .from("conversations")
      .insert(insertPayload)
      .select()
      .single();

    if (error) {
      console.error("Failed to create conversation:", error);
      return NextResponse.json(
        { error: "Failed to create conversation" },
        { status: 500 }
      );
    }

    // Insert initial assistant message when created from a notification
    if (notificationTitle && conversation) {
      const greeting = notificationBody
        ? `**${notificationTitle}**\n\n${notificationBody}\n\nI can help you with this. What would you like to do?`
        : `**${notificationTitle}**\n\nI can help you with this. What would you like to do?`;

      await supabase.from("chat_messages").insert({
        conversation_id: conversation.id,
        role: "assistant",
        content: greeting,
        metadata: { source: "notification" },
      });

      await supabase
        .from("conversations")
        .update({ title: notificationTitle })
        .eq("id", conversation.id);
    }

    return NextResponse.json({ conversation });

  } catch (error) {
    console.error("Conversations POST Error:", error);
    return NextResponse.json(
      { error: "Failed to create conversation" },
      { status: 500 }
    );
  }
}
