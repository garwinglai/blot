/**
 * POST /api/images/reject-request
 * Persist rejected ImageRequest as draft and append follow-up message.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FOLLOW_UP_MESSAGE =
  "Draft saved. What would you like to change—wireframe, copy, layout, or something else?";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const conversation_id = body.conversation_id ?? body.payload?.conversation_id;
    const image_request = body.image_request ?? body.payload?.image_request;

    if (!conversation_id || typeof conversation_id !== "string") {
      return NextResponse.json({ error: "conversation_id is required" }, { status: 400 });
    }
    if (!image_request || typeof image_request !== "object") {
      return NextResponse.json({ error: "image_request is required" }, { status: 400 });
    }

    const { data: conversation, error: convError } = await supabase
      .from("conversations")
      .select("id, metadata")
      .eq("id", conversation_id)
      .eq("user_id", user.id)
      .single();

    if (convError || !conversation) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    const existingMeta = conversation.metadata || {};
    const updatedMeta = {
      ...existingMeta,
      pending_image_request: {
        image_request,
        rejected_at: new Date().toISOString(),
      },
    };

    const [{ error: updateError }, { error: insertError }] = await Promise.all([
      supabase
        .from("conversations")
        .update({ metadata: updatedMeta, updated_at: new Date().toISOString() })
        .eq("id", conversation_id)
        .eq("user_id", user.id),
      supabase
        .from("chat_messages")
        .insert({
          conversation_id,
          role: "assistant",
          content: FOLLOW_UP_MESSAGE,
          metadata: {},
        })
        .select()
        .single(),
    ]);

    if (updateError) {
      console.error("[reject-request] Failed to update conversation:", updateError);
      return NextResponse.json({ error: "Failed to save draft" }, { status: 500 });
    }
    if (insertError) {
      console.error("[reject-request] Failed to insert follow-up message:", insertError);
      return NextResponse.json({ error: "Failed to add follow-up message" }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[reject-request]", err);
    return NextResponse.json(
      { error: err.message || "Request failed" },
      { status: 500 }
    );
  }
}
