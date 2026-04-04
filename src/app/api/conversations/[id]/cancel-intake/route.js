import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

const CANCEL_RESPONSE = "Plan cancelled. What else can I help you with?";

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    const { id } = await params;
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: conv } = await supabase
      .from("conversations")
      .select("id")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (!conv) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const now = new Date().toISOString();

    const { data: userMsg } = await supabase
      .from("chat_messages")
      .insert({
        conversation_id: id,
        role: "user",
        content: "Cancel the campaign planning.",
        metadata: { intakeCancel: true },
        created_at: now,
      })
      .select()
      .single();

    const { data: assistantMsg } = await supabase
      .from("chat_messages")
      .insert({
        conversation_id: id,
        role: "assistant",
        content: CANCEL_RESPONSE,
        metadata: {},
        created_at: now,
      })
      .select()
      .single();

    return NextResponse.json({ userMessage: userMsg, assistantMessage: assistantMsg });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
